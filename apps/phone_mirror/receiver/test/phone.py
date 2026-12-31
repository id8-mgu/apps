#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""A pretend iPhone for the tests: AirPlay's pairing by code and its screen mirroring, as UxPlay expects them. It cannot
show that a real iPhone does the same. Needs the Python package `cryptography`, and playfair.so (UxPlay's lib/playfair
as a shared library) to make a stream key.

    phone.py <port> <identity file> pair <code file> | mirror <h264 file> [seconds] | <a trick, see TRICKS>
"""
import ctypes, hashlib, json, os, plistlib, socket, struct, sys, threading, time
from cryptography.hazmat.primitives import serialization as ser
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms as alg, modes

N = int('AC6BDB41324A9A9BF166DE5E1389582FAF72B6651987EE07FC3192943DB56050A37329CBB4A099ED8193E0757767A13DD52312AB4B03310DCD7F48A9DA04FD50E8083969EDB767B0CF6095179A163AB3661A05FBD5FAAAE82918A9962F0B93B855F97993EC975EEAA80D740ADBF4FF747359D041D5C33EA71D281E446B14773BCA97B43A23FB801676BD207A436C6481F1D2B9078717461A5B9D32E688F87748544523B524B0D57D5EA77A2775D2ECFA032CFBDBF52FB3786160279004E57AE6AF874E7303CE53299CCC041C7BC308D82A5698F3A8D0C38271AE35F8E9DBFBB694B5C803D89F7AE435DE236D525F54759B65E372FCD68EF20FA7111F9E4AFF73', 16)
G = 2
raw = lambda n: n.to_bytes((n.bit_length() + 7) // 8, 'big')
sha1 = lambda *b: hashlib.sha1(b''.join(b)).digest()
sha512 = lambda *b: hashlib.sha512(b''.join(b)).digest()
num = lambda b: int.from_bytes(b, 'big')
pub = lambda k: k.public_key().public_bytes(ser.Encoding.Raw, ser.PublicFormat.Raw)
BPL = 'application/x-apple-binary-plist'


class Refused(Exception):
    pass


class Phone:
    def __init__(self, port, ident, host='127.0.0.1'):
        self.port, self.host, self.ident = port + 1, host, ident   # (UxPlay: pictures on the first port, talk on the second)
        if os.path.exists(ident):
            j = json.load(open(ident)); self.id, seed = j['id'], bytes.fromhex(j['seed'])
        else:
            r = os.urandom(6); self.id, seed = ':'.join('%02X' % b for b in r), os.urandom(32)
            json.dump({'id': self.id, 'seed': seed.hex()}, open(ident, 'w'))
        self.key = Ed25519PrivateKey.from_private_bytes(seed)
        self.s, self.cseq, self.shared = None, 0, b''
        self.connect()

    last = None

    def connect(self):
        # one at a time: UxPlay answers 409 while another one is there
        if Phone.last: Phone.last.close(); time.sleep(.15)
        self.s = socket.create_connection((self.host, self.port), 5); self.s.settimeout(8); Phone.last = self.s

    def ask(self, method, url, body=b'', kind='application/octet-stream', proto='RTSP/1.0'):
        if isinstance(body, dict): body, kind = plistlib.dumps(body, fmt=plistlib.FMT_BINARY), BPL
        self.cseq += 1
        self.s.sendall(('%s %s %s\r\nCSeq: %d\r\nUser-Agent: AirPlay/870.14.1\r\n%s\r\n' % (method, url, proto, self.cseq, 'Content-Type: %s\r\nContent-Length: %d\r\n' % (kind, len(body)) if body else '')).encode() + body)
        b = b''
        while b'\r\n\r\n' not in b:
            d = self.s.recv(65536)
            if not d: raise Refused('closed at %s' % url)
            b += d
        head, rest = b.split(b'\r\n\r\n', 1)
        n = [int(l.split(b':')[1]) for l in head.split(b'\r\n') if l.lower().startswith(b'content-length')]
        while n and len(rest) < n[0]: rest += self.s.recv(65536)
        code = int(head.split()[1])
        if code != 200: raise Refused('%s %s: %d' % (method, url, code))
        return plistlib.loads(rest) if rest.startswith(b'bplist') else rest

    def srp(self, code):
        """AirPlay's pair-setup-pin, from start to end"""
        r = self.ask('POST', '/pair-setup-pin', {'method': 'pin', 'user': self.id})
        s, B, a = num(r['salt']), num(r['pk']), num(os.urandom(32))
        A = pow(G, a, N); pad = lambda n: n.to_bytes(256, 'big')
        x = num(sha1(raw(s), sha1(self.id.encode(), b':', code.encode()))); k = num(sha1(pad(N), pad(G))); u = num(sha1(pad(A), pad(B)))
        S = raw(pow((B - k * pow(G, x, N)) % N, a + u * x, N)); K = sha1(S, b'\0\0\0\0') + sha1(S, b'\0\0\0\1')
        hx = bytes(p ^ q for p, q in zip(sha1(raw(N)), sha1(raw(G))))
        M = sha1(hx, sha1(self.id.encode()), raw(s), raw(A), raw(B), K)
        r = self.ask('POST', '/pair-setup-pin', {'pk': raw(A), 'proof': M})
        assert r['proof'] == sha1(raw(A), M, K), 'the car did not know the code'
        ak, iv = sha512(b'Pair-Setup-AES-Key', K)[:16], bytearray(sha512(b'Pair-Setup-AES-IV', K)[:16]); iv[15] = (iv[15] + 1) & 255
        e = Cipher(alg.AES(ak), modes.GCM(bytes(iv))).encryptor(); c = e.update(pub(self.key)) + e.finalize()
        self.ask('POST', '/pair-setup-pin', {'epk': c, 'authTag': e.tag})

    def verify(self, key=None, claim=None):
        """pair-verify: shows that we hold our key. claim: a key we name but do not hold"""
        key = key or self.key; e = X25519PrivateKey.generate(); mine = pub(e)
        r = self.ask('POST', '/pair-verify', b'\1\0\0\0' + mine + (claim or pub(key)))
        if len(r) != 96: raise Refused('pair-verify: no answer')
        theirs = r[:32]; self.shared = e.exchange(X25519PublicKey.from_public_bytes(theirs))
        c = Cipher(alg.AES(sha512(b'Pair-Verify-AES-Key', self.shared)[:16]), modes.CTR(sha512(b'Pair-Verify-AES-IV', self.shared)[:16])).encryptor()
        c.update(bytes(64)); self.ask('POST', '/pair-verify', b'\0\0\0\0' + c.update(key.sign(mine + theirs)))

    def pair(self, code):
        self.ask('POST', '/pair-pin-start')
        self.srp(code())
        self.verify()

    def setup(self, name='Test phone'):
        """the first SETUP: gives the stream key"""
        hello = b'FPLY\3\1\1\0\0\0\0\4\2\0\2\xbb'
        assert len(self.ask('POST', '/fp-setup', hello)) == 142
        # (any message and any key will do: what the car makes of them, playfair tells us too)
        msg = b'FPLY\3\1\3\0\0\0\0\x98\0' + bytes([0x8f, 0x1a, 0x9c]) + os.urandom(148); ekey = b'FPLY\1\2\1\0\0\0\0<\0\0\0\0' + os.urandom(56)
        assert len(self.ask('POST', '/fp-setup', msg)) == 32
        out = ctypes.create_string_buffer(16)
        ctypes.CDLL(os.environ['PLAYFAIR']).playfair_decrypt(ctypes.create_string_buffer(msg, 164), ctypes.create_string_buffer(ekey, 72), out)
        self.aes = sha512(out.raw, self.shared)[:16] if self.shared else out.raw
        self.udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); self.udp.bind(('0.0.0.0', 0)); threading.Thread(target=self.clock, daemon=True).start()
        self.url = 'rtsp://%s/1' % self.host; self.iv = os.urandom(16)
        return self.ask('SETUP', self.url, {'deviceID': self.id, 'name': name, 'model': 'iPhone0,0', 'ekey': ekey, 'eiv': self.iv, 'timingProtocol': 'NTP', 'timingPort': self.udp.getsockname()[1], 'isScreenMirroringSession': True})

    def clock(self):
        while True:
            try: d, a = self.udp.recvfrom(256)
            except OSError: return
            t = self.ntp(); self.udp.sendto(b'\x80\xd3\0\7\0\0\0\0' + d[24:32] + struct.pack('>QQ', t, t), a)

    ntp = staticmethod(lambda: int((time.time() + 2208988800) * 2 ** 32))

    def mirror(self, units, seconds, size=(332, 720), sound=None):
        """units: [(is it a key frame, sps, pps, slices)]   sound: packets sent along with them"""
        cid = num(os.urandom(7))
        r = self.ask('SETUP', self.url, {'streams': [{'type': 110, 'streamConnectionID': cid}]})
        v = socket.create_connection((self.host, r['streams'][0]['dataPort']), 5)
        c = Cipher(alg.AES(sha512(b'AirPlayStreamKey%d' % cid, self.aes)[:16]), modes.CTR(sha512(b'AirPlayStreamIV%d' % cid, self.aes)[:16])).encryptor()
        self.ask('RECORD', self.url)
        a = None
        if sound:
            r = self.ask('SETUP', self.url, {'streams': [{'type': 96, 'ct': 8, 'spf': 480, 'audioFormat': 0x1000000, 'controlPort': 0, 'usingScreen': True}]}); a = (self.host, r['streams'][0]['dataPort'])
            self.ask('SET_PARAMETER', self.url, b'volume: 0.0\r\n', 'text/parameters')
        end, last, seq = time.time() + seconds, 0, 0
        while time.time() < end:
            for key, sps, pps, nals in units:
                if time.time() >= end: break
                t = struct.pack('<Q', self.ntp())
                if key:
                    f = struct.pack('<2f', *size); p = b'\1' + sps[1:4] + b'\xff\xe1' + struct.pack('>H', len(sps)) + sps + b'\1' + struct.pack('>H', len(pps)) + pps
                    h = (struct.pack('<I', len(p)) + b'\1\0\x16\1' + t + f).ljust(40, b'\0') + f + bytes(8) + f; v.sendall(h.ljust(128, b'\0') + p)
                p = b''.join(struct.pack('>I', len(n)) + n for n in nals); e = c.update(p); pad = -len(p) % 16; c.update(bytes(pad))
                v.sendall((struct.pack('<I', len(e)) + (b'\0\x10' if key else b'\0\0') + b'\0\0' + t).ljust(128, b'\0') + e)
                if a:
                    for _ in range(3):
                        q = sound[seq % len(sound)]; n = len(q) // 16 * 16; z = Cipher(alg.AES(self.aes), modes.CBC(self.iv)).encryptor(); seq += 1
                        self.udp.sendto(b'\x80\x60' + struct.pack('>HII', seq & 65535, seq * 480, 1) + z.update(q[:n]) + q[n:], a)
                if time.time() - last > 2: last = time.time(); self.ask('POST', '/feedback')
                time.sleep(1 / 30)
        self.ask('TEARDOWN', self.url, {'streams': [{'type': 110}]}); self.ask('TEARDOWN', self.url, {}); v.close(); self.s.close()


def units(path):
    out, sps, pps = [], b'', b''
    for n in open(path, 'rb').read().replace(b'\0\0\0\1', b'\0\0\1').split(b'\0\0\1')[1:]:
        t = n[0] & 31
        if t == 7: sps = n
        elif t == 8: pps = n
        elif t in (1, 5): out.append((t == 5, sps, pps, [n]))
    return out


def wait_code(path):
    def f():
        for _ in range(80):
            try:
                s = open(path).read().strip()
                if s: return s
            except OSError: pass
            time.sleep(0.05)
        raise Refused('no code was shown')
    return f


if __name__ == '__main__':
    p = Phone(int(sys.argv[1]), sys.argv[2]); do = sys.argv[3]
    try:
        if do == 'pair': p.pair(wait_code(sys.argv[4])); p.setup(sys.argv[5] if len(sys.argv) > 5 else 'Test phone')
        elif do == 'mirror': p.verify(); p.setup(sys.argv[6] if len(sys.argv) > 6 else 'Test phone'); p.mirror(units(sys.argv[4]), float(sys.argv[5]))
        print('ok')
    except Refused as e:
        print('refused:', e); sys.exit(2)

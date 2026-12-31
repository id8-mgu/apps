#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""test_service.py <node 8>: the service on the head unit's own Node, with the real receiver, a pretend iPhone and a
pretend firewall. Run it as root, as the car does. First: receiver/build.sh and receiver/test/run.sh."""
import atexit, base64, json, os, shutil, socket, subprocess, sys, tempfile, threading, time
here = os.path.dirname(os.path.abspath(__file__)); rx = os.path.join(here, '../../receiver')
sys.path.insert(0, rx + '/test'); os.environ['PLAYFAIR'] = rx + '/build/test/playfair.so'
import phone
from phone import Phone, Refused, pub

t = tempfile.mkdtemp(prefix='mirrord-'); os.chmod(t, 0o755); sock = t + '/ctl.sock'; names = t + '/con'; os.mkdir(names); open(names + '/x.db', 'wb').write(b'\0\1BMW 54321\0..BMW 12345\0BMW 12345\0')
for f, g in (('mirror-rx', 'out/mirror-rx'), ('stub', 'out/stub')): (shutil.copytree if f == 'stub' else shutil.copy)(rx + '/build/' + g, t + '/' + f)
svc = t + '/svc'; shutil.copytree(here + '/..', svc, ignore=shutil.ignore_patterns('test'))
shutil.copy(sys.argv[1], t + '/node'); os.chmod(t + '/node', 0o755)
nft = t + '/nft.json'; atexit.register(lambda: subprocess.run(['pkill', '-9', '-f', t + '/mirror-rx']))
env = dict(os.environ, MIRROR_SOCK=sock, MIRROR_STATE=t + '/state', MIRROR_BIN=t + '/mirror-rx', MIRROR_FRAMES=t + '/frames', MIRROR_NAMES=names, MIRROR_PORT='17400', MIRROR_TICK='400', MIRROR_NET='lo=127.0.0.1',
           MIRROR_NFT=here + '/fakenft.py', FAKENFT=nft, MIRROR_RX_ENV=json.dumps({'LD_LIBRARY_PATH': t + '/stub', 'MGU_VIDEO_OFF': '1'}))
out = []


def service():
    p = subprocess.Popen([t + '/node', svc + '/mirrord.js'], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT); atexit.register(p.kill)
    threading.Thread(target=lambda: [out.append(l.decode()) for l in p.stdout], daemon=True).start()
    until(lambda: 'ready\n' in out); return p


def until(f, what='', s=8):
    e = time.time() + s
    while time.time() < e:
        if f(): return
        time.sleep(.03)
    raise AssertionError('never: %s %s\n%s' % (what, a.st if 'a' in globals() else '', ''.join(out)))


class App:
    def __init__(self):
        self.c = socket.socket(socket.AF_UNIX); self.c.connect(sock); self.st, self.diag, self.seen = {}, None, []; threading.Thread(target=self.read, daemon=True).start(); until(lambda: self.st)
    def read(self):
        b = b''
        while True:
            try: d = self.c.recv(65536)
            except OSError: return
            if not d: return
            b += d
            while b'\n' in b:
                l, b = b.split(b'\n', 1); m = json.loads(l)
                if m['ev'] == 'state': self.st = m; self.seen.append(m['state'])
                else: self.diag = m['lines']
    def do(self, **m): self.c.sendall(json.dumps(m).encode() + b'\n')
    def close(self): self.c.shutdown(socket.SHUT_RDWR); self.c.close()       # (close alone waits for the reading thread)
    def is_(self, *w): until(lambda: self.st['state'] in w, w)


def rules():
    try: return sum(len(c[4]) for c in json.load(open(nft))['c'])
    except OSError: return 0
def listening():
    try: socket.create_connection(('127.0.0.1', 17401), 1).close(); return True
    except OSError: return False
def code():
    until(lambda: a.st['code'], 'a code'); return a.st['code']


p = service(); a = App(); assert a.st['state'] == 'off' and not listening() and rules() == 0; assert oct(os.stat(sock).st_mode)[-3:] == '660' and os.stat(sock).st_gid == 12202
print('nothing listens before the app asks: ok')
a.do(cmd='on', on=True); a.is_('wait'); assert listening() and rules() == 10, rules(); assert a.st['name'] == 'BMW 12345'
assert os.stat('/proc/%s' % subprocess.check_output(['pgrep', '-f', t + '/mirror-rx']).split()[0].decode()).st_uid == 65534
print("the app opens: the receiver runs as nobody, under the car's name, the firewall is open: ok")
time.sleep(.3); me = Phone(17400, t + '/me'); me.pair(code); me.setup('My phone'); until(lambda: a.st['phones'] and a.st['phones'][0]['name'] == 'My phone'); assert a.st['code'] is None and 'code' in a.seen
me.mirror(phone.units(rx + '/build/test/upright.h264'), 2.5)
# (without the head unit's GPU the picture cannot be decoded, and the service must say so)
assert 'on' in a.seen; a.do(cmd='diag'); until(lambda: a.diag); print('  ' + '\n  '.join(a.diag)); a.is_('wait')
print('pairing, picture, and the end: ok')
until(lambda: a.st['state'] == 'wait')
c = json.load(open(nft)); c['c'][3][4] = []; json.dump(c, open(nft, 'w')); until(lambda: rules() == 10, 'rules put back'); print('another program empties its table, ours come back: ok')
b = App(); b.do(cmd='on', on=True); a.do(cmd='on', on=False); time.sleep(.6); assert listening(); b.close(); until(lambda: a.st['state'] == 'off' and rules() == 0); assert not listening(); print('the last app goes: off, firewall shut: ok')
a.do(cmd='on', on=True); a.is_('wait'); time.sleep(.3); me = Phone(17400, t + '/me'); me.verify(); me.setup('My phone'); print('known after a new start: ok')
a.do(cmd='forget', id=a.st['phones'][0]['id']); until(lambda: a.st['phones'] == []); a.seen.clear(); until(lambda: a.st['state'] == 'wait' and listening(), 'back'); time.sleep(.3)
me = Phone(17400, t + '/me')
try: me.verify(); raise SystemExit('a removed phone was let in')
except Refused: print('a removed phone needs a code: ok')
subprocess.run(['pkill', '-9', '-f', t + '/mirror-rx']); until(lambda: a.st['state'] == 'starting'); a.is_('wait'); print('a receiver that dies is started again: ok')
p.kill(); time.sleep(.2); a.close(); assert rules() == 10; subprocess.run(['pkill', '-9', '-f', t + '/mirror-rx']); out.clear(); p = service(); assert rules() == 0; print('killed: the next start shuts the firewall: ok')
a = App(); a.do(cmd='on', on=True); a.is_('wait'); p.terminate(); p.wait(6); assert rules() == 0 and not listening(); time.sleep(.3); print('stopped: all shut: ok')
s = ''.join(out); assert not any(w in s for w in ('12345', '54321', 'My phone', '127.0.0.1', '1740')), s; print('nothing private in the log: ok')
os.remove(t + '/mirror-rx'); out.clear(); p = service(); a = App(); a.do(cmd='on', on=True); until(lambda: a.st['state'] == 'failed', 'failed', 14); assert rules() == 0; print('a receiver that cannot start: says so, firewall shut: ok'); p.terminate(); p.wait(6)
shutil.rmtree(t)

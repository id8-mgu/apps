#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The receiver with a pretend iPhone (phone.py): the code, the ways round it, and what comes in. Runs inside
ubuntu:18.04's libraries through run.sh. The GPU decoder and a real iPhone are not in it."""
import atexit, json, os, socket, subprocess, sys, tempfile, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import phone
from phone import Phone, Refused, pub

RX, MEDIA = sys.argv[1], sys.argv[2]
tmp = tempfile.mkdtemp(prefix='mirror-'); OWN = ':'.join(['02'] + ['%02x' % b for b in os.urandom(5)])


class Rx:
    def __init__(self, port, known=(), env={}, name='BMW 12345'):
        self.port, self.ev, self.log = port, [], []
        reg = os.path.join(tmp, 'known-%d' % port); open(reg, 'w').write(''.join(k + ',x\n' for k in known))
        e = dict(os.environ, HOME=tmp, UXPLAY_MDNS_IPV4='127.0.0.1', MGU_VIDEO_OFF='1'); e.update(env)
        self.p = subprocess.Popen([RX, '-n', name, '-nh', '-p', str(port), '-m', OWN, '-s', '1920x720@60', '-pin', '-reg', reg, '-key', os.path.join(tmp, 'key.pem'), '-reset', '6', '-nofreeze'], env=e, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        threading.Thread(target=self.read, daemon=True).start(); atexit.register(self.p.kill)
        for _ in range(80):
            try: socket.create_connection(('127.0.0.1', port + 1), 1).close(); break
            except OSError: time.sleep(.1)
        assert self.p.poll() is None, 'the receiver ended: ' + '\n'.join(self.log)

    def read(self):
        for l in self.p.stdout:
            l = l.decode('utf8', 'replace').rstrip()
            if l.startswith('MGU '): self.ev.append(json.loads(l[4:]))
            else: self.log.append(l)

    def got(self, ev): return [e for e in self.ev if e['ev'] == ev]

    def code(self):
        n = len(self.got('code'))
        def f():
            for _ in range(60):
                if len(self.got('code')) > n: return self.got('code')[-1]['a']
                time.sleep(0.05)
            raise Refused('no code was shown')
        return f

    def end(self):
        alive = self.p.poll() is None; self.p.terminate(); self.p.wait(5); assert alive, 'the receiver had ended'


def refused(f, *a):
    try: f(*a)
    except (Refused, ConnectionError): return
    raise AssertionError('was let in')


ident = lambda n: os.path.join(tmp, n)
r = Rx(17300); port = r.port
me = Phone(port, ident('me')); f = me.ask('GET', '/info'); assert f['name'] == 'BMW 12345' and f['model'] == 'AppleTV5,4', f
print('says what it is: ok')

p = Phone(port, ident('x')); refused(p.setup)
p = Phone(port, ident('x')); refused(p.verify)
p = Phone(port, ident('x')); refused(p.ask, 'RECORD', 'rtsp://x/1')
print('a stranger is refused: ok')
# UxPlay's own two gaps: the open way of pairing, and 0000 when no code was shown
p = Phone(port, ident('x')); p.ask('POST', '/pair-setup', pub(p.key)); refused(p.verify); refused(p.setup)
p = Phone(port, ident('x')); p.ask('POST', '/pair-setup', pub(p.key)); refused(p.setup)
p = Phone(port, ident('x')); refused(p.srp, '0000')
p = Phone(port, ident('x')); refused(p.ask, 'GET', '/server-info', b'', 'text/plain', 'HTTP/1.1'); 
print('the ways round the code are shut: ok')

p = Phone(port, ident('x')); c = r.code(); refused(p.pair, lambda: '%04d' % ((int(c()) + 1) % 10000 or 1)); assert not r.got('paired')
p = Phone(port, ident('x')); refused(p.srp, r.got('code')[-1]['a'])
print('a wrong code, and a code used twice: ok')

me = Phone(port, ident('me')); me.pair(r.code()); assert r.got('paired')[0]['a'].startswith(__import__('base64').b64encode(pub(me.key)).decode()[:40]); me.setup('My phone')
time.sleep(.3); assert [e['c'] for e in r.got('paired')] == ['', 'My phone'], r.got('paired'); key = r.got('paired')[0]['a']; me.s.close()
print('the right code: ok')
p = Phone(port, ident('x')); p.verify(p.key, pub(me.key)); refused(p.setup)   # (UxPlay says 200 and hangs up)
print('naming a known phone without its key: ok')
r.end()

r = Rx(17310, [key]); port = r.port
me = Phone(port, ident('me')); me.verify(); me.setup('My phone')
me.mirror(phone.units(MEDIA + '/upright.h264'), 3, sound=[os.urandom(200) for _ in range(9)])   # (a phone sends its sound too: dropped, and no harm)
time.sleep(.5); s = [e for e in r.got('stats') if e['fps'] > 0]; assert s and s[-1]['idr'] >= 1 and s[-1]['sps'] >= 1 and s[-1]['frames'] > 40, r.ev
assert not r.got('code'); assert r.got('client')[0]['name'] == 'My phone'; assert r.got('video')[0]['w'] == 332 and r.got('video')[0]['h'] == 720, r.got('video')
assert r.got('stop'), r.ev[-5:]
print('a known phone mirrors without a code: ok (%d pictures)' % s[-1]['frames'])
n = len(r.got('decoder')); me = Phone(port, ident('me')); me.verify(); me.setup('My phone'); me.mirror(phone.units(MEDIA + '/upright.h264'), 1.5); time.sleep(.3); assert len(r.got('decoder')) > n
print('and again: ok')
r.end()

r = Rx(17320); port = r.port
for i in range(6): p = Phone(port, ident('x')); refused(p.pair, lambda c=r.code(): '%04d' % ((int(c()) + 7) % 10000))
p = Phone(port, ident('x')); refused(p.pair, r.code()); assert len(r.got('code')) == 6
print('no more than six codes: ok')
r.end()

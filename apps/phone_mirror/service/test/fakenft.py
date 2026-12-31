#!/usr/bin/env python3
# a pretend `nft` for the tests: three tables as a head unit has them, kept in $FAKENFT
import json, os, sys
F, a = os.environ['FAKENFT'], sys.argv[1:]
try: d = json.load(open(F))
except OSError: d = {'n': 10, 'c': [['ip', 'filter', 'input', 'input', []], ['ip', 'filter', 'output', 'output', []], ['ip', 'nat', 'post', 'postrouting', []], ['inet', 'mgu_uplink', 'in', 'input', []], ['ip6', 'filter', 'input', 'input', []]]}
if 'list' in a:
    for f, t, c, h, r in d['c']:
        print('table %s %s { # handle 1\n\tchain %s { # handle 2\n\t\ttype filter hook %s priority 0; policy drop;' % (f, t, c, h)); print('\t\ttcp dport 22 accept # handle 3')
        for n, x in r: print('\t\t%s # handle %d' % (x, n))
        print('\t}\n}')
else:
    ch = [q for q in d['c'] if q[:3] == a[2:5]][0]
    if a[0] == 'insert': d['n'] += 1; ch[4].insert(0, [d['n'], ' '.join(a[5:])])
    elif a[0] == 'delete': n = len(ch[4]); ch[4] = [q for q in ch[4] if q[0] != int(a[6])]; assert len(ch[4]) < n
    json.dump(d, open(F, 'w'))

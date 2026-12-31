'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * nft.js - the holes in the head unit's firewall that a phone needs, while the app is waiting for one and no longer.
 * From myAirPlay (github.com/aurelmarius/bmw-apps, native/aurelm-myairplay/nft.js), shortened.
 *
 * A packet must be let through by every base chain on its way, so the rules go to the top of each IPv4 input and output
 * chain, for one network and our ports only. Each carries COMMENT, and remove() takes out every rule that does, whoever
 * left it. Another program may rewrite its own table meanwhile (mgu-uplink does), so apply() is called again and again.
 */
const { execFileSync } = require('child_process');
const COMMENT = 'phone-mirror-d', NFT = process.env.MIRROR_NFT || 'nft';

// (ulimit -c 1: a crash of nft must not reach the head unit's crash handler, which would restart it)
const run = (args) => execFileSync('/bin/sh', ['-c', 'ulimit -c 1; exec "$0" "$@"', NFT].concat(args), { encoding: 'utf8', timeout: 8000, maxBuffer: 8 << 20, stdio: ['ignore', 'pipe', 'pipe'] });

/** `nft -a list ruleset` -> [{ family, table, chain, hook, ours: [handle] }] */
function parse(text) {
    const chains = []; let family = null, table = null, cur = null, m;
    String(text).split('\n').forEach((line) => {
        const s = line.trim();
        if ((m = /^table\s+(\S+)\s+(\S+)\s*\{/.exec(s))) { family = m[1]; table = m[2]; cur = null; return; }
        if ((m = /^chain\s+(\S+)\s*\{/.exec(s)) && table) { cur = { family, table, chain: m[1], hook: null, ours: [] }; chains.push(cur); return; }
        if (!cur) return;
        if ((m = /\btype\s+\S+\s+hook\s+(\w+)/.exec(s))) { cur.hook = m[1]; return; }
        if (s.indexOf('comment "' + COMMENT + '"') >= 0 && (m = /#\s*handle\s+(\d+)\s*$/.exec(s))) cur.ours.push(m[1]);
    });
    return chains;
}

/** o: { iface, ports, uid }: ports are the receiver's, tcp and udp alike; out only from the receiver's own user */
function rulesFor(hook, o) {
    const i = JSON.stringify(o.iface), p = '{ ' + o.ports.join(', ') + ' }', u = ' meta skuid ' + o.uid;
    if (hook === 'input') return ['iifname ' + i + ' tcp dport ' + p, 'iifname ' + i + ' udp dport ' + p, 'iifname ' + i + ' udp dport 5353'];
    return ['oifname ' + i + ' tcp sport ' + p, 'oifname ' + i + u + ' udp sport ' + p, 'oifname ' + i + u + ' udp dport 5353', 'oifname ' + i + u + ' udp sport 5353'];
}
const ways = (chains) => chains.filter((c) => (c.family === 'ip' || c.family === 'inet') && (c.hook === 'input' || c.hook === 'output'));
let last = '';

/** puts the rules where they are missing. @returns { chains, changed, errors } */
function apply(o) {
    const key = JSON.stringify(o), out = { chains: 0, changed: 0, errors: [] };
    ways(parse(run(['-a', 'list', 'ruleset']))).forEach((c) => {
        const want = rulesFor(c.hook, o).map((r) => r + ' accept'), at = [c.family, c.table, c.chain]; out.chains++;
        if (c.ours.length === want.length && last === key) return;
        try {
            c.ours.forEach((h) => run(['delete', 'rule'].concat(at, 'handle', h)));
            want.forEach((r) => run(['insert', 'rule'].concat(at, r.split(' '), 'comment', '"' + COMMENT + '"')));
            out.changed++;
        } catch (e) { out.errors.push(at.join(' ') + ': ' + String(e.stderr || e.message || e).trim().split('\n')[0].slice(0, 120)); }
    });
    last = key;
    return out;
}

/** takes out every rule of ours. @returns how many */
function remove() {
    let n = 0; last = '';
    parse(run(['-a', 'list', 'ruleset'])).forEach((c) => c.ours.forEach((h) => { try { run(['delete', 'rule', c.family, c.table, c.chain, 'handle', h]); n++; } catch (e) { /* gone already */ } }));
    return n;
}
module.exports = { COMMENT, parse, rulesFor, apply, remove };

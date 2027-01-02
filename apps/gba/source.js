'use strict';
/**
 * source.js - download games from a GitHub repo the PERSON pastes in.
 *
 * The app ships with no source. The person adds one (for example "owner/repo") under Games, and may only
 * add games they are entitled to - homebrew or games they own. We never ship or suggest a repo of
 * commercial games. The repo address stays on the car; it is never sent in reports.
 *
 * Safety: github.com over HTTPS only, public repos, no sign-in or token; only .gba/.agb files; a size
 * limit; the file name is made safe; a downloaded file is only ever loaded by the emulator, never run.
 *
 * Node 8, no dependencies. One small GitHub API call lists the repo; the file itself comes from
 * raw.githubusercontent.com.
 */
const https = require('https');
const fs = require('fs');
const path = require('path');

const UA = 'gba-mgu-app';                 // generic, no personal detail
const MAX_BYTES = 48 * 1024 * 1024;       // a GBA ROM is at most 32 MB; leave headroom
const API = 'api.github.com';
const RAW = 'raw.githubusercontent.com';
const ALLOWED = { 'api.github.com': 1, 'raw.githubusercontent.com': 1, 'codeload.github.com': 1, 'objects.githubusercontent.com': 1, 'raw.github.com': 1 };

/** Parse "owner/repo", "github.com/owner/repo", a full URL, with an optional /tree/<branch>. null if not GitHub. */
function parseRepo(input) {
    if (!input) return null;
    let s = String(input).trim();
    s = s.replace(/^https?:\/\//i, '').replace(/^github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
    const parts = s.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0], repo = parts[1];
    if (!/^[A-Za-z0-9._-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repo)) return null;
    let branch = null;
    if (parts[2] === 'tree' && parts[3]) branch = parts.slice(3).join('/');
    return { owner, repo, branch };
}

/** A safe rom file name: basename only, a short allow-list, keep a .gba/.agb ending. */
function safeName(p) {
    let base = String(p).split('/').pop().split('\\').pop();
    const m = /\.(gba|agb)$/i.exec(base);
    const ext = m ? m[0].toLowerCase() : '.gba';
    let stem = base.slice(0, base.length - (m ? m[0].length : 0));
    stem = stem.replace(/[^A-Za-z0-9 ._()-]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!stem) stem = 'game';
    return stem + ext;
}

function getJson(host, reqPath, cb) {
    if (!ALLOWED[host]) return cb(new Error('host not allowed'));
    let done = false;
    const req = https.get({ host: host, path: reqPath, headers: { 'User-Agent': UA, 'Accept': 'application/vnd.github+json' } }, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) { res.resume(); return; }
        if (res.statusCode === 403) { res.resume(); return fin(new Error('GitHub is busy, try again in a minute')); }
        if (res.statusCode === 404) { res.resume(); return fin(new Error('not found - is the repo public and spelled right?')); }
        if (res.statusCode !== 200) { res.resume(); return fin(new Error('GitHub replied ' + res.statusCode)); }
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', (d) => { buf += d; if (buf.length > 8 * 1024 * 1024) { req.abort(); fin(new Error('list too large')); } });
        res.on('end', () => { try { fin(null, JSON.parse(buf)); } catch (e) { fin(new Error('GitHub sent something unexpected')); } });
    });
    req.on('error', (e) => fin(e));
    req.setTimeout(15000, () => req.abort());
    function fin(err, val) { if (done) return; done = true; cb(err, val); }
}

/** List the .gba/.agb files in a repo. cb(err, { repo, branch, items:[{path,name,size}] }). */
function list(input, cb) {
    const r = parseRepo(input);
    if (!r) return cb(new Error('Enter a GitHub repo, like owner/repo'));
    const afterBranch = (branch) => {
        getJson(API, '/repos/' + r.owner + '/' + r.repo + '/git/trees/' + encodeURIComponent(branch) + '?recursive=1', (e, tree) => {
            if (e) return cb(e);
            const items = [];
            (tree && tree.tree || []).forEach((t) => {
                if (t.type !== 'blob' || !/\.(gba|agb)$/i.test(t.path)) return;
                if (t.size != null && t.size > MAX_BYTES) return;
                items.push({ path: t.path, name: safeName(t.path), size: t.size || 0 });
            });
            items.sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1);
            cb(null, { repo: r.owner + '/' + r.repo, owner: r.owner, name: r.repo, branch: branch, items: items });
        });
    };
    if (r.branch) return afterBranch(r.branch);
    getJson(API, '/repos/' + r.owner + '/' + r.repo, (e, info) => {
        if (e) return cb(e);
        afterBranch((info && info.default_branch) || 'main');
    });
}

/** Download one item into romDir. cb(err, finalPath). Enforces the size limit and a safe name. */
function download(owner, repo, branch, item, romDir, cb) {
    const name = safeName(item.name || item.path);
    const dest = path.join(romDir, name);
    const tmp = dest + '.part';
    const rawPath = '/' + owner + '/' + repo + '/' + encodeURIComponent(branch) + '/' + item.path.split('/').map(encodeURIComponent).join('/');
    let done = false, got = 0, file = null, redirects = 0;
    const fin = (err, val) => {
        if (done) return; done = true;
        if (file) { try { file.close(); } catch (e) {} }
        if (err) { try { fs.unlinkSync(tmp); } catch (e) {} return cb(err); }
        try { fs.renameSync(tmp, dest); } catch (e) { return cb(e); }
        cb(null, name);
    };
    const go = (host, p) => {
        if (!ALLOWED[host]) return fin(new Error('host not allowed'));
        const req = https.get({ host: host, path: p, headers: { 'User-Agent': UA } }, (res) => {
            if (res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 307) {
                res.resume();
                if (++redirects > 5) return fin(new Error('too many redirects'));
                let loc = res.headers.location || '';
                try { const u = require('url').parse(loc); return go(u.host, u.path); } catch (e) { return fin(new Error('bad redirect')); }
            }
            if (res.statusCode === 404) { res.resume(); return fin(new Error('file not found on GitHub')); }
            if (res.statusCode !== 200) { res.resume(); return fin(new Error('GitHub replied ' + res.statusCode)); }
            const len = Number(res.headers['content-length'] || 0);
            if (len && len > MAX_BYTES) { res.resume(); return fin(new Error('that game is too large (over ' + Math.round(MAX_BYTES / 1048576) + ' MB)')); }
            file = fs.createWriteStream(tmp);
            res.on('data', (d) => { got += d.length; if (got > MAX_BYTES) { req.abort(); fin(new Error('that game is too large')); } });
            res.pipe(file);
            file.on('finish', () => fin(null));
            file.on('error', (e) => fin(e));
        });
        req.on('error', (e) => fin(e));
        req.setTimeout(120000, () => req.abort());
    };
    go(RAW, rawPath);
}

module.exports = { parseRepo, safeName, list, download, MAX_BYTES };

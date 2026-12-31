'use strict';
/**
 * reports.js - sends what errors.js kept, and one "this car used the app" for each day of use, to the maker's own service.
 * Only while the Store's internet is on for this app, and only while the owner leaves it on (it is on from the start, and
 * every app shows the switch). Nothing in it names the car, the owner or a place. Without internet it all waits in the
 * app's data folder and goes at the next connection. It never disturbs the app.
 *
 * Besides that, and only as the public privacy text says: the car's model code and the head unit's software with a day of use,
 * and, once a day is over, which of the app's own pages were opened and in which of five bands its time on the screen fell.
 *   rp.page('options') when a page is opened: only names listed in app.json's "pages" count. rp.seen(true) and rp.seen(false) as the
 *   app is shown and left (the kit does that).
 *
 * The maker's own car can also send whole reports, once it has been paired with a code that only the maker knows:
 *   rp.pair('code').then(...);  rp.paired;  rp.send('Title', 'a few lines', object).then((issue) => ...);
 * If a report cannot go now, send fails with e.kept = true: it is kept, and goes by itself later. rp.waiting counts them.
 *
 *   const rp = new Reports({ url, dir, app, version, hmi, faults, log }); rp.start(); rp.opened(); rp.on = false;
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), https = require('https'), http = require('http'), dns = require('dns'), zlib = require('zlib');
// looked at every minute, because a drive can be short; after a failure ten minutes' rest
const EVERY = 60e3, WAIT = 10 * 60e3, HOUR = 60 * 60e3, DAYS = 62, KEPT = 5;
// the bands of time on the screen, in minutes; at most so many days of them in one message
const BANDS = [1, 5, 15, 60], LOOKS = 10, MODEL = /^[A-Z]{1,2}\d{2,3}$/;
const REFUSED = /^answer (400|413)/;      // the service will never take it
const VIN = /\b(?=[A-HJ-NPR-Z0-9]*\d)(?=[A-HJ-NPR-Z0-9]*[A-HJ-NPR-Z])[A-HJ-NPR-Z0-9]{17}\b/g;

class Reports {
    constructor(o) {
        Object.assign(this, { on: true, now: Date.now, first: +process.env.MGU_REPORTS_FIRST || 90e3 }, o);
        this.file = path.join(o.dir, 'reports.json'); this.busy = false; this.not = 0;
        try { this.st = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}; } catch (e) { this.st = {}; }
        this.on = this.st.share !== false && !this.st.off;
        // faults from before the app could send anything stay in the car
        if (!this.st.since) { this.st.since = this.day(); this.forget(); this.save(); }
    }
    /** what is waiting is not sent, and neither are log lines from until now, also if the same fault comes back */
    forget() {
        this.faults.list.forEach((e) => { e.sent = e.count; e.stale = true; delete e.once; }); this.faults.last.length = 0; this.faults.write();
        delete this.st.faultsAt;
        // (an install that was never counted is counted when it is on again)
        if ((this.st.days || []).some((q) => q.first_ever)) this.st.last = '';
        if (this.st.days) this.st.days = [];
        delete this.st.looks; if (this.from) this.from = this.now();
        this.dropKept();
    }
    /** the owner's switch, kept. What happened while it was off is never sent */
    set(on) { const was = this.on; this.on = !!on; this.st.share = this.on; delete this.st.off; if (!was || !on) this.forget(); this.save(); }
    get paired() { return !!this.st.token; }
    save() { try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.st)); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { /* data folder not writable */ } }
    /** today, once: kept until it has been sent */
    record() {
        const d = this.day(), st = this.st;
        // (a clock that is not set yet would count this car on a wrong day)
        if (!this.url || !this.on || d < '2026-12') return;
        if (!st.days) { st.days = []; st.last = st.last || st.day || ''; delete st.day; }
        // the clock was ahead before
        if (st.last > d) { st.days = st.days.filter((q) => q.d <= d); st.last = st.days.length ? st.days[st.days.length - 1].d : '0000-00-00'; }
        if (st.last === d) return;
        st.days.push({ d, used: true, first_ever: !st.last, first_this_month: st.last.slice(0, 7) !== d.slice(0, 7) });
        st.last = d;
        if (st.days.length > DAYS) { const old = st.days.shift(); if (old.first_ever) st.days[0].first_ever = true; }
        this.save();
    }
    /** the app was looked at. If today has been sent already, only this follows */
    opened() {
        const d = this.day(), st = this.st;
        if (!this.url || !this.on || st.opened === d || d < '2026-12') return;
        this.record(); st.opened = d;
        const q = st.days.find((e) => e.d === d);
        if (q) q.opened = true; else st.days.push({ d, opened: true });
        this.save();
    }
    /** what the app was used for on one day, kept until that day is over and it has been sent */
    look() {
        const d = this.day(), st = this.st;
        if (!this.url || !this.on || d < '2026-12') return null;
        const l = st.looks = (st.looks || []).filter((q) => q.d <= d);
        let q = l.find((e) => e.d === d);
        if (!q) { q = { d, ms: 0, pages: [] }; l.push(q); if (l.length > DAYS) l.shift(); }
        return q;
    }
    page(name) {
        if ((this.pages || []).indexOf(name) < 0) return;
        const q = this.look();
        if (q && q.pages.indexOf(name) < 0) { q.pages.push(name); this.save(); }
    }
    /** on the screen, or not any more */
    seen(on) { if (on) this.opened(); if (this.from) this.spent(); this.from = on ? this.now() : 0; }
    /** the time since the last look at the clock. Never more than two minutes: the head unit slept, or its clock was set */
    spent() {
        const t = this.now(), ms = Math.min(2 * EVERY, Math.max(0, t - this.from)), q = this.look();
        this.from = t;
        if (q) { q.ms += ms; this.save(); }
    }
    /** the model code, such as the one for all M2: kept, because the car does not always tell it */
    model(code) { if (this.url && this.on && MODEL.test(code) && this.st.model !== code) { this.st.model = code; this.save(); } }
    /** the head unit's software, year and week only: "BMW MGU 23w50.3-1-4 (mgu-high)" is 23w50 */
    software() {
        for (const f of this.about || ['/etc/os-release-id-dlt', '/etc/os-release']) {
            try { const m = /(?:^|[^0-9A-Za-z])(\d\dw\d\d)(?![0-9A-Za-z])/.exec(fs.readFileSync(f, 'utf8')); if (m) return m[1]; } catch (e) { /* the next */ }
        }
        return undefined;
    }
    day() { return new Date(this.now()).toISOString().slice(0, 10); }
    start() {
        if (!this.url) return this;
        const go = () => this.tick().catch(() => {});
        [setTimeout(go, this.first), setInterval(go, EVERY)].forEach((t) => t.unref && t.unref());
        return this;
    }
    /** the Store's internet, for this app: { dns: [] } or null */
    lease() { try { return JSON.parse(fs.readFileSync(path.join(this.dir, 'uplink.json'), 'utf8')); } catch (e) { return null; } }
    /** all that waits, if there is internet: true if something went */
    async tick() {
        if (this.from) this.spent();
        if (!this.on || !this.url || this.busy) return false;
        this.record();
        const net = this.lease();
        if (!net) { this.not = 0; return false; }          // (the next connection is tried at once)
        if (this.now() < this.not || this.day() < '2026-12') return false;
        this.busy = true;
        try {
            let any = false, full = null;
            // (enough for today, says the service: that waits, but whole reports from a paired car do not count there)
            try {
                any = await this.sendDays(net);
                if (this.on && await this.sendLooks(net)) any = true;
                const t = this.now(), at = this.st.faultsAt || 0, due = t < at || t >= at + HOUR;
                for (let i = 0; i < 10 && this.on && await this.sendFaults(net, due); i++) any = true;
            } catch (e) { if (!/^answer 429/.test(e && e.message)) throw e; full = e; }
            for (let i = 0; i < KEPT && this.on && await this.sendKept(net); i++) any = true;
            if (full) throw full;
            this.told = false;
            return any;
        } catch (e) {
            this.not = this.now() + (/^answer 429/.test(e && e.message) ? HOUR : WAIT);
            if (this.log && !this.told) this.log.info('reports: not sent (' + (e && e.message || e) + '), trying again later');
            this.told = true;
            return false;
        } finally { this.busy = false; }
    }
    async sendDays(net) {
        const st = this.st, go = st.days || [];
        if (!go.length) return false;
        this.number(go); this.save(); st.days = [];
        try { await this.post('/v1/day', { v: 1, app: this.app, version: this.version, hmi: this.hmi, model: st.model, software: this.software(), days: go }, net); } catch (e) {
            // back in front of what came meanwhile
            if (this.on) { st.days.forEach((q) => { const o = go.find((g) => g.d === q.d); if (o) Object.assign(o, q); else go.push(q); }); st.days = go; }
            throw e;
        }
        this.save();
        return true;
    }
    /** the days that are over, in a message of their own that does not say which car it is */
    async sendLooks(net) {
        const d = this.day(), go = (this.st.looks || []).filter((q) => q.d < d).slice(0, LOOKS);
        if (!go.length) return false;
        this.number(go); this.save();
        await this.post('/v1/day', { v: 1, app: this.app, version: this.version, days: [], looks: go.map((q) => ({ d: q.d, pages: q.pages, time: BANDS.filter((m) => q.ms >= m * 60e3).length, once: q.once })) }, net);
        this.st.looks = (this.st.looks || []).filter((q) => go.indexOf(q) < 0); this.save();
        return true;
    }
    /** a new error or a crash goes at once. That a known one came again goes with it, or once an hour (due): BMW's library repeats some every minute */
    async sendFaults(net, due) {
        const wait = this.faults.list.filter((e) => e.count > (e.sent || 0)), first = (e) => (e.crash ? 0 : e.sent ? 2 : 1);
        if (!due && !wait.some((e) => first(e) < 2)) return false;
        // a crash first: the service then knows which errors only repeat it
        const bad = [0, 1, 2].reduce((l, k) => l.concat(wait.filter((e) => first(e) === k)), []).slice(0, 5), n = bad.map((e) => e.count);
        if (!bad.length) return false;
        this.number(bad); this.faults.write();
        await this.post('/v1/errors', { v: 1, app: this.app, version: this.version, errors: bad.map((e) => ({ level: e.level, crash: !!e.crash, text: e.text, count: e.count - (e.sent || 0), before: e.before, once: e.once })) }, net);
        bad.forEach((e, i) => { e.sent = Math.max(e.sent || 0, n[i]); delete e.once; }); this.faults.write();
        this.st.faultsAt = this.now(); this.save();
        return true;
    }
    /**
     * a random number for one day of use, or for one error until it has been sent. It is made just before the first try and used
     * again only when that same thing has to go again, because the answer got lost: the service then counts it once. It says
     * nothing about the car, and no two days or errors share one.
     */
    number(list) { list.forEach((q) => { if (!q.once) q.once = crypto.randomBytes(12).toString('hex'); }); }
    /** the maker's own car: the code for a token, kept in the app's data folder */
    pair(code) {
        const net = this.lease();
        if (!this.url || !net) return Promise.reject(new Error('no internet'));
        return this.post('/v1/pair', { v: 1, app: this.app, version: this.version, code: String(code) }, net).then((a) => {
            const t = JSON.parse(a).token; if (!/^[0-9a-f]{48}$/.test(t)) throw new Error('no token'); this.st.token = t; this.save();
        });
    }
    unpair() { delete this.st.token; this.dropKept(); this.save(); }
    /** a whole report from a paired car, packed. The caller takes private values out first; a VIN is taken out here as well */
    async send(title, summary, report) {
        if (!this.url || !this.st.token) throw new Error('not paired');
        const vin = (s) => s.replace(VIN, '(VIN)'), at = new Date(this.now()).toISOString();
        const data = await new Promise((ok, no) => zlib.gzip(vin(JSON.stringify(report)), { level: 9 }, (e, z) => (e ? no(e) : ok(z.toString('base64')))));
        const body = { v: 1, app: this.app, version: this.version, at, title: vin(String(title)), summary: vin(String(summary)), data }, net = this.lease();
        try {
            if (!net) throw new Error('no internet');
            return JSON.parse(await this.post('/v1/car', body, net, this.st.token)).issue;
        } catch (e) {
            if (!REFUSED.test(e.message) && this.on && this.st.token && this.keep(body)) { const k = new Error('kept: ' + e.message); k.kept = true; throw k; }
            throw e;
        }
    }
    /** reports that wait: a file each, the newest few */
    kept() { try { return fs.readdirSync(this.dir).filter((f) => /^report-kept-\d+\.json$/.test(f)).sort(); } catch (e) { return []; } }
    get waiting() { if (this.nKept === undefined) this.nKept = this.kept().length; return this.nKept; }
    drop(f) { try { fs.unlinkSync(path.join(this.dir, f)); } catch (e) { /* gone */ } this.nKept = undefined; }
    dropKept() { this.kept().forEach((f) => this.drop(f)); }
    keep(body) {
        let at = this.now(), f; const have = this.kept();
        do f = 'report-kept-' + String(at++).padStart(15, '0') + '.json'; while (have.indexOf(f) >= 0);
        try { fs.writeFileSync(path.join(this.dir, f + '.tmp'), JSON.stringify(body)); fs.renameSync(path.join(this.dir, f + '.tmp'), path.join(this.dir, f)); } catch (e) { return false; }
        have.concat(f).slice(0, -KEPT).forEach((o) => this.drop(o)); this.nKept = undefined;
        return true;
    }
    async sendKept(net) {
        const f = this.kept()[0];
        if (!f || !this.st.token) return false;
        let body; try { body = JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8')); } catch (e) { this.drop(f); return true; }
        try { await this.post('/v1/car', body, net, this.st.token); } catch (e) { if (!REFUSED.test(e.message)) throw e; }
        this.drop(f);
        return true;
    }
    /** the car's own resolver does not reach the internet: names go to the servers that came with the connection */
    find(host, net) {
        if (/^[\d.]+$/.test(host)) return Promise.resolve(host);
        return new Promise((ok, no) => {
            const r = new dns.Resolver(), t = setTimeout(() => { r.cancel(); no(new Error('no answer for the name')); }, 8000);
            try { if (net.dns && net.dns.length) r.setServers(net.dns); } catch (e) { /* the system's */ }
            r.resolve4(host, (e, a) => { clearTimeout(t); if (e) no(e); else ok(a[0]); });
        });
    }
    post(to, body, net, token) {
        const m = /^(https?):\/\/([^/:]+)(?::(\d+))?$/.exec(this.url), data = Buffer.from(JSON.stringify(body));
        return this.find(m[2], net).then((ip) => new Promise((ok, no) => {
            const q = (m[1] === 'https' ? https : http).request({ host: ip, port: m[3] || (m[1] === 'https' ? 443 : 80), servername: m[2], path: to, method: 'POST', ca: ROOTS, agent: false,
                headers: Object.assign({ host: m[2], 'content-type': 'application/json', 'content-length': data.length }, token && { authorization: 'Bearer ' + token }) },
            (r) => { let a = ''; r.setEncoding('utf8'); r.on('data', (c) => { a += c; }); r.on('end', () => (r.statusCode === 204 || r.statusCode === 200 ? ok(a) : no(new Error('answer ' + r.statusCode + (r.statusCode === 502 ? ': ' + a.slice(0, 200) : ''))))); });
            q.setTimeout(token ? 60000 : 10000, () => q.abort());
            q.on('error', no); q.end(data);
        }));
    }
}
/** the public certificate roots that Cloudflare's addresses use; the car's Node is older than some of them */
const ROOTS = [`-----BEGIN CERTIFICATE-----
MIIFVzCCAz+gAwIBAgINAgPlk28xsBNJiGuiFzANBgkqhkiG9w0BAQwFADBHMQsw
CQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExMQzEU
MBIGA1UEAxMLR1RTIFJvb3QgUjEwHhcNMTYwNjIyMDAwMDAwWhcNMzYwNjIyMDAw
MDAwWjBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZp
Y2VzIExMQzEUMBIGA1UEAxMLR1RTIFJvb3QgUjEwggIiMA0GCSqGSIb3DQEBAQUA
A4ICDwAwggIKAoICAQC2EQKLHuOhd5s73L+UPreVp0A8of2C+X0yBoJx9vaMf/vo
27xqLpeXo4xL+Sv2sfnOhB2x+cWX3u+58qPpvBKJXqeqUqv4IyfLpLGcY9vXmX7w
Cl7raKb0xlpHDU0QM+NOsROjyBhsS+z8CZDfnWQpJSMHobTSPS5g4M/SCYe7zUjw
TcLCeoiKu7rPWRnWr4+wB7CeMfGCwcDfLqZtbBkOtdh+JhpFAz2weaSUKK0Pfybl
qAj+lug8aJRT7oM6iCsVlgmy4HqMLnXWnOunVmSPlk9orj2XwoSPwLxAwAtcvfaH
szVsrBhQf4TgTM2S0yDpM7xSma8ytSmzJSq0SPly4cpk9+aCEI3oncKKiPo4Zor8
Y/kB+Xj9e1x3+naH+uzfsQ55lVe0vSbv1gHR6xYKu44LtcXFilWr06zqkUspzBmk
MiVOKvFlRNACzqrOSbTqn3yDsEB750Orp2yjj32JgfpMpf/VjsPOS+C12LOORc92
wO1AK/1TD7Cn1TsNsYqiA94xrcx36m97PtbfkSIS5r762DL8EGMUUXLeXdYWk70p
aDPvOmbsB4om3xPXV2V4J95eSRQAogB/mqghtqmxlbCluQ0WEdrHbEg8QOB+DVrN
VjzRlwW5y0vtOUucxD/SVRNuJLDWcfr0wbrM7Rv1/oFB2ACYPTrIrnqYNxgFlQID
AQABo0IwQDAOBgNVHQ8BAf8EBAMCAYYwDwYDVR0TAQH/BAUwAwEB/zAdBgNVHQ4E
FgQU5K8rJnEaK0gnhS9SZizv8IkTcT4wDQYJKoZIhvcNAQEMBQADggIBAJ+qQibb
C5u+/x6Wki4+omVKapi6Ist9wTrYggoGxval3sBOh2Z5ofmmWJyq+bXmYOfg6LEe
QkEzCzc9zolwFcq1JKjPa7XSQCGYzyI0zzvFIoTgxQ6KfF2I5DUkzps+GlQebtuy
h6f88/qBVRRiClmpIgUxPoLW7ttXNLwzldMXG+gnoot7TiYaelpkttGsN/H9oPM4
7HLwEXWdyzRSjeZ2axfG34arJ45JK3VmgRAhpuo+9K4l/3wV3s6MJT/KYnAK9y8J
ZgfIPxz88NtFMN9iiMG1D53Dn0reWVlHxYciNuaCp+0KueIHoI17eko8cdLiA6Ef
MgfdG+RCzgwARWGAtQsgWSl4vflVy2PFPEz0tv/bal8xa5meLMFrUKTX5hgUvYU/
Z6tGn6D/Qqc6f1zLXbBwHSs09dR2CQzreExZBfMzQsNhFRAbd03OIozUhfJFfbdT
6u9AWpQKXCBfTkBdYiJ23//OYb2MI3jSNwLgjt7RETeJ9r/tSQdirpLsQBqvFAnZ
0E6yove+7u7Y/9waLd64NnHi/Hm3lCXRSHNboTXns5lndcEZOitHTtNCjv0xyBZm
2tIMPNuzjsmhDYAPexZ3FL//2wmUspO8IFgV6dtxQ/PeEMMA3KgqlbbC1j+Qa3bb
bP6MvPJwNQzcmRk13NfIRmPVNnGuV/u3gm3c
-----END CERTIFICATE-----
`, `-----BEGIN CERTIFICATE-----
MIICCTCCAY6gAwIBAgINAgPlwGjvYxqccpBQUjAKBggqhkjOPQQDAzBHMQswCQYD
VQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExMQzEUMBIG
A1UEAxMLR1RTIFJvb3QgUjQwHhcNMTYwNjIyMDAwMDAwWhcNMzYwNjIyMDAwMDAw
WjBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2Vz
IExMQzEUMBIGA1UEAxMLR1RTIFJvb3QgUjQwdjAQBgcqhkjOPQIBBgUrgQQAIgNi
AATzdHOnaItgrkO4NcWBMHtLSZ37wWHO5t5GvWvVYRg1rkDdc/eJkTBa6zzuhXyi
QHY7qca4R9gq55KRanPpsXI5nymfopjTX15YhmUPoYRlBtHci8nHc8iMai/lxKvR
HYqjQjBAMA4GA1UdDwEB/wQEAwIBhjAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQW
BBSATNbrdP9JNqPV2Py1PsVq8JQdjDAKBggqhkjOPQQDAwNpADBmAjEA6ED/g94D
9J+uHXqnLrmvT/aDHQ4thQEd0dlq7A/Cr8deVl5c1RxYIigL9zC2L7F8AjEA8GE8
p/SgguMh1YQdc4acLa/KNJvxn7kjNuK8YAOdgLOaVsjh4rsUecrNIdSUtUlD
-----END CERTIFICATE-----
`, `-----BEGIN CERTIFICATE-----
MIIFazCCA1OgAwIBAgIRAIIQz7DSQONZRGPgu2OCiwAwDQYJKoZIhvcNAQELBQAw
TzELMAkGA1UEBhMCVVMxKTAnBgNVBAoTIEludGVybmV0IFNlY3VyaXR5IFJlc2Vh
cmNoIEdyb3VwMRUwEwYDVQQDEwxJU1JHIFJvb3QgWDEwHhcNMTUwNjA0MTEwNDM4
WhcNMzUwNjA0MTEwNDM4WjBPMQswCQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJu
ZXQgU2VjdXJpdHkgUmVzZWFyY2ggR3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBY
MTCCAiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBAK3oJHP0FDfzm54rVygc
h77ct984kIxuPOZXoHj3dcKi/vVqbvYATyjb3miGbESTtrFj/RQSa78f0uoxmyF+
0TM8ukj13Xnfs7j/EvEhmkvBioZxaUpmZmyPfjxwv60pIgbz5MDmgK7iS4+3mX6U
A5/TR5d8mUgjU+g4rk8Kb4Mu0UlXjIB0ttov0DiNewNwIRt18jA8+o+u3dpjq+sW
T8KOEUt+zwvo/7V3LvSye0rgTBIlDHCNAymg4VMk7BPZ7hm/ELNKjD+Jo2FR3qyH
B5T0Y3HsLuJvW5iB4YlcNHlsdu87kGJ55tukmi8mxdAQ4Q7e2RCOFvu396j3x+UC
B5iPNgiV5+I3lg02dZ77DnKxHZu8A/lJBdiB3QW0KtZB6awBdpUKD9jf1b0SHzUv
KBds0pjBqAlkd25HN7rOrFleaJ1/ctaJxQZBKT5ZPt0m9STJEadao0xAH0ahmbWn
OlFuhjuefXKnEgV4We0+UXgVCwOPjdAvBbI+e0ocS3MFEvzG6uBQE3xDk3SzynTn
jh8BCNAw1FtxNrQHusEwMFxIt4I7mKZ9YIqioymCzLq9gwQbooMDQaHWBfEbwrbw
qHyGO0aoSCqI3Haadr8faqU9GY/rOPNk3sgrDQoo//fb4hVC1CLQJ13hef4Y53CI
rU7m2Ys6xt0nUW7/vGT1M0NPAgMBAAGjQjBAMA4GA1UdDwEB/wQEAwIBBjAPBgNV
HRMBAf8EBTADAQH/MB0GA1UdDgQWBBR5tFnme7bl5AFzgAiIyBpY9umbbjANBgkq
hkiG9w0BAQsFAAOCAgEAVR9YqbyyqFDQDLHYGmkgJykIrGF1XIpu+ILlaS/V9lZL
ubhzEFnTIZd+50xx+7LSYK05qAvqFyFWhfFQDlnrzuBZ6brJFe+GnY+EgPbk6ZGQ
3BebYhtF8GaV0nxvwuo77x/Py9auJ/GpsMiu/X1+mvoiBOv/2X/qkSsisRcOj/KK
NFtY2PwByVS5uCbMiogziUwthDyC3+6WVwW6LLv3xLfHTjuCvjHIInNzktHCgKQ5
ORAzI4JMPJ+GslWYHb4phowim57iaztXOoJwTdwJx4nLCgdNbOhdjsnvzqvHu7Ur
TkXWStAmzOVyyghqpZXjFaH3pO3JLF+l+/+sKAIuvtd7u+Nxe5AW0wdeRlN8NwdC
jNPElpzVmbUq4JUagEiuTDkHzsxHpFKVK7q4+63SM1N95R1NbdWhscdCb+ZAJzVc
oyi3B43njTOQ5yOf+1CceWxG1bQVs5ZufpsMljq4Ui0/1lvh+wjChP4kqKOJ2qxq
4RgqsahDYVvTH9w7jXbyLeiNdd8XM2w9U/t7y0Ff/9yi0GE44Za4rF2LN9d11TPA
mRGunUHBcnWEvgJBQl9nJEiU0Zsnvgc/ubhPgXRR4Xq37Z0j4r7g1SgEEzwxA57d
emyPxgcYxn/eR44/KJ4EBs+lVDR3veyJm+kXQ99b21/+jh5Xos1AnX5iItreGCc=
-----END CERTIFICATE-----
`, `-----BEGIN CERTIFICATE-----
MIICGzCCAaGgAwIBAgIQQdKd0XLq7qeAwSxs6S+HUjAKBggqhkjOPQQDAzBPMQsw
CQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJuZXQgU2VjdXJpdHkgUmVzZWFyY2gg
R3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBYMjAeFw0yMDA5MDQwMDAwMDBaFw00
MDA5MTcxNjAwMDBaME8xCzAJBgNVBAYTAlVTMSkwJwYDVQQKEyBJbnRlcm5ldCBT
ZWN1cml0eSBSZXNlYXJjaCBHcm91cDEVMBMGA1UEAxMMSVNSRyBSb290IFgyMHYw
EAYHKoZIzj0CAQYFK4EEACIDYgAEzZvVn4CDCuwJSvMWSj5cz3es3mcFDR0HttwW
+1qLFNvicWDEukWVEYmO6gbf9yoWHKS5xcUy4APgHoIYOIvXRdgKam7mAHf7AlF9
ItgKbppbd9/w+kHsOdx1ymgHDB/qo0IwQDAOBgNVHQ8BAf8EBAMCAQYwDwYDVR0T
AQH/BAUwAwEB/zAdBgNVHQ4EFgQUfEKWrt5LSDv6kviejM9ti6lyN5UwCgYIKoZI
zj0EAwMDaAAwZQIwe3lORlCEwkSHRhtFcP9Ymd70/aTSVaYgLXTWNLxBo1BfASdW
tL4ndQavEi51mI38AjEAi/V3bNTIZargCyzuFJ0nN6T5U6VR5CmD1/iQMVtCnwr1
/q4AaOeMSQ+2b1tbFfLn
-----END CERTIFICATE-----
`, `-----BEGIN CERTIFICATE-----
MIICOjCCAcCgAwIBAgIQFAP1q/s3ixdAW+JDsqXRxDAKBggqhkjOPQQDAzBOMQsw
CQYDVQQGEwJVUzEYMBYGA1UECgwPU1NMIENvcnBvcmF0aW9uMSUwIwYDVQQDDBxT
U0wuY29tIFRMUyBFQ0MgUm9vdCBDQSAyMDIyMB4XDTIyMDgyNTE2MzM0OFoXDTQ2
MDgxOTE2MzM0N1owTjELMAkGA1UEBhMCVVMxGDAWBgNVBAoMD1NTTCBDb3Jwb3Jh
dGlvbjElMCMGA1UEAwwcU1NMLmNvbSBUTFMgRUNDIFJvb3QgQ0EgMjAyMjB2MBAG
ByqGSM49AgEGBSuBBAAiA2IABEUpNXP6wrgjzhR9qLFNoFs27iosU8NgCTWyJGYm
acCzldZdkkAZDsalE3D07xJRKF3nzL35PIXBz5SQySvOkkJYWWf9lCcQZIxPBLFN
SeR7T5v15wj4A4j3p8OSSxlUgaNjMGEwDwYDVR0TAQH/BAUwAwEB/zAfBgNVHSME
GDAWgBSJjy+j6CugFFR781a4Jl9nOAuc0DAdBgNVHQ4EFgQUiY8vo+groBRUe/NW
uCZfZzgLnNAwDgYDVR0PAQH/BAQDAgGGMAoGCCqGSM49BAMDA2gAMGUCMFXjIlbp
15IkWE8elDIPDAI2wv2sdDJO4fscgIijzPvX6yv/N33w7deedWo1dlJF4AIxAMeN
b0Igj762TVntd00pxCAgRWSGOlDGxK0tk/UYfXLtqc/ErFc2KAhl3zx5Zn6g6g==
-----END CERTIFICATE-----
`, `-----BEGIN CERTIFICATE-----
MIIFiTCCA3GgAwIBAgIQb77arXO9CEDii02+1PdbkTANBgkqhkiG9w0BAQsFADBO
MQswCQYDVQQGEwJVUzEYMBYGA1UECgwPU1NMIENvcnBvcmF0aW9uMSUwIwYDVQQD
DBxTU0wuY29tIFRMUyBSU0EgUm9vdCBDQSAyMDIyMB4XDTIyMDgyNTE2MzQyMloX
DTQ2MDgxOTE2MzQyMVowTjELMAkGA1UEBhMCVVMxGDAWBgNVBAoMD1NTTCBDb3Jw
b3JhdGlvbjElMCMGA1UEAwwcU1NMLmNvbSBUTFMgUlNBIFJvb3QgQ0EgMjAyMjCC
AiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBANCkCXJPQIgSYT41I57u9nTP
L3tYPc48DRAokC+X94xI2KDYJbFMsBFMF3NQ0CJKY7uB0ylu1bUJPiYYf7ISf5OY
t6/wNr/y7hienDtSxUcZXXTzZGbVXcdotL8bHAajvI9AI7YexoS9UcQbOcGV0ins
S657Lb85/bRi3pZ7QcacoOAGcvvwB5cJOYF0r/c0WRFXCsJbwST0MXMwgsadugL3
PnxEX4MN8/HdIGkWCVDi1FW24IBydm5MR7d1VVm0U3TZlMZBrViKMWYPHqIbKUBO
L9975hYsLfy/7PO0+r4Y9ptJ1O4Fbtk085zx7AGL0SDGD6C1vBdOSHtRwvzpXGk3
R2azaPgVKPC506QVzFpPulJwoxJF3ca6TvvC0PeoUidtbnm1jPx7jMEWTO6Af77w
dr5BUxIzrlo4QqvXDz5BjXYHMtWrifZOZ9mxQnUjbvPNQrL8VfVThxc7wDNY8VLS
+YCk8OjwO4s4zKTGkH8PnP2L0aPP2oOnaclQNtVcBdIKQXTbYxE3waWglksejBYS
d66UNHsef8JmAOSqg+qKkK3ONkRN0VHpvB/zagX9wHQfJRlAUW7qglFA35u5CCoG
AtUjHBPW6dvbxrB6y3snm/vg1UYk7RBLY0ulBY+6uB0rpvqR4pJSvezrZ5dtmi2f
gTIFZzL7SAg/2SW4BCUvAgMBAAGjYzBhMA8GA1UdEwEB/wQFMAMBAf8wHwYDVR0j
BBgwFoAU+y437uOEeicuzRk1sTN8/9REQrkwHQYDVR0OBBYEFPsuN+7jhHonLs0Z
NbEzfP/UREK5MA4GA1UdDwEB/wQEAwIBhjANBgkqhkiG9w0BAQsFAAOCAgEAjYlt
hEUY8U+zoO9opMAdrDC8Z2awms22qyIZZtM7QbUQnRC6cm4pJCAcAZli05bg4vsM
QtfhWsSWTVTNj8pDU/0quOr4ZcoBwq1gaAafORpR2eCNJvkLTqVTJXojpBzOCBvf
R4iyrT7gJ4eLSYwfqUdYe5byiB0YrrPRpgqU+tvT5TgKa3kSM/tKWTcWQA673vWJ
DPFs0/dRa1419dvAJuoSc06pkZCmF8NsLzjUo3KUQyxi4U5cMj29TH0ZR6LDSeeW
P4+a0zvkEdiLA9z2tmBVGKaBUfPhqBVq6+AL8BQx1rmMRTqoENjwuSfr98t67wVy
lrXEj5ZzxOhWc5y8aVFjvO9nHEMaX3cZHxj4HCUp+UmZKbaSPaKDN7EgkaibMOlq
bLQjk2UEqxHzDh1TJElTHaE/nUiSEeJ9DU/1172iWD54nR4fK/4huxoTtrEoZP2w
AgDHbICivRZQIA9ygV/MlP+7mea6kMvq+cYMwq7FGc4zoWtcu358NFcXrfA/rs3q
r5nsLFR+jM4uElZI7xc7P0peYNLcdDa8pUNjyw9bowJWCZ4kLOGGgYz+qxcs+sji
Mho6/4UIyYOf8kpIEFR3N+2ivEC+5BB09+Rbu7nzifmPQdjH5FCQNYA+HLhNkNPU
98OwoX6EyneSMSy4kLGCenROmxMmtNVQZlR4rmA=
-----END CERTIFICATE-----
`].filter((s) => s.trim());
module.exports = { Reports };

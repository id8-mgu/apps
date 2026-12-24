'use strict';
/**
 * Fault Scanner - fault codes of every control unit, Check Control messages and service dates.
 *   scan.js    reads and clears the codes   codes.js  what a code means, in our own words
 *   look.js    the style and the screen's parts                              cluster.js  Check Control and service, from the car's signals
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const { statusInfo } = require('./kit/diag');
const { watchCondition } = require('./kit/condition');
const { Scanner } = require('./scan');
const { explain, unitName, hex } = require('./codes');
const cluster = require('./cluster');
const LOOK = require('./look');
const fonts = require('./kit/fonts'), carfont = require('./carfont');
Object.assign(fonts.alias, { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' });
const themes = require('./kit/themes');
themes.theme = () => themes.THEMES.m8;

const { TEXT, DIM, HEAD, LINE, HLINE, GO, WARN, OFF } = LOOK;
const FONT_DIRS = ['/var/opt/car-fonts', '/usr/share/didui', '/mnt/dataro/dataro2/hmi/common/font', '/var/opt/cluster-render/fonts', '/usr/share'].map((d) => [d, d === '/usr/share' ? 4 : 2]);
const FONT_NAMES = ['BMW_TA_LG.otf', 'BMWTALG.ttf', 'BMWTALG.otf', 'BMW_TA_LG.ttf', 'BMW_TA_RG.otf', 'BMWTARG.ttf', 'BMWTNA_LG.otf', 'BMWTNA_RG.otf'];
/** the car's own font when this app may read it, else the kit's Hind */
function useCarFont(log) {
    try {
        let data = null;
        try { data = require('./bmwfont'); } catch (e) { /* a build without it */ }
        if (!data) { const f = carfont.find(FONT_DIRS, FONT_NAMES, log); if (!f) { log.info("the car's font was not found: the app's own is used"); return; } data = fs.readFileSync(f); }
        fonts.add('car', carfont.bake(carfont.parse(data), [32, 38, 44]));
        Object.assign(fonts.alias, { label: 'car', light: 'car', bold: 'car', num: 'car' });
    } catch (e) { log.warn("the car's font: " + (e && e.message || e)); }
}

const MENU = [['faults', 'Faults'], ['cc', 'Check Control'], ['service', 'Service'], ['options', 'Options']];
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const STATE = { ACTIVE: 'Active', 'WARNING LAMP': 'Active, warning light on', PENDING: 'Seen once, not confirmed', STORED: 'Stored', HISTORY: 'Old' };
const active = (k) => !!(k.status & 0x81);
const stateOf = (k) => STATE[statusInfo(k.status).label];
const BITS = [[0x01, 'Failing now'], [0x02, 'Failed this drive'], [0x08, 'Confirmed'], [0x80, 'Asks for a warning light']];

mgu.run({
    async start(ctx) {
        const { ui, log, signals } = ctx, look = new LOOK.Look(MENU, (p) => open(p)), car = {};
        useCarFont(log);
        const rp = ctx.reports && ctx.reports.url ? ctx.reports : null;       // the kit's reports.js: errors and usage. No fault code or kept value may be logged (scan.js)
        const file = (n) => path.join(ctx.dataDir, n);
        const load = (n) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')) || null; } catch (e) { if (e.code !== 'ENOENT') log.warn(n + ': ' + (e.code || 'not readable, starting without it')); return null; } };
        const store = (n, v) => { try { fs.writeFileSync(file(n + '.new'), JSON.stringify(v)); fs.renameSync(file(n + '.new'), file(n)); } catch (e) { log.warn(n + ': ' + e.message); } };
        const opts = Object.assign({ lhd: false, scanOpen: false }, load('options.json'));
        look.lhd = opts.lhd;
        const setOpt = (k, v) => () => { opts[k] = v; look.lhd = opts.lhd; store('options.json', opts); };

        let page = 'faults', scan = load('scan.json'), unit = null, code = null, detail = null, work = null, msg = '', done = '', ask = null, seen = 0;
        if (scan && !Array.isArray(scan.units)) scan = null;
        const scanner = new Scanner({ signals, log, car });
        const data = cluster.listen(signals, log);
        const w = (i, h) => signals.watch(i, '1', h, log).catch((e) => log.warn(i + ': ' + (e && e.message || e)));
        w('de.bmw.infotainment.vehicle.Vehicle2', { statusCarSpeed2: (v) => { const n = v && v.speedVehicleCentreOfGravity; car.speed = typeof n === 'number' && n !== 65535 ? n : undefined; } });
        w('de.bmw.infotainment.vehicle.CDS', { statusEngineSpeed2: (v) => { const n = v && v.actualValueRPMEngineCrankshaft; car.rpm = typeof n === 'number' && n !== 65535 ? n : undefined; } });
        watchCondition(signals, log, (n) => { car.state = n; }, { strict: true });

        function open(p) { page = p; unit = code = detail = null; look.reset(); }
        const faulty = () => (scan ? scan.units.filter((u) => u.codes.length) : []);
        const all = () => faulty().reduce((l, u) => l.concat(u.codes.map((k) => ({ u, k }))), []);
        const failed = (e) => { msg = e && e.message || String(e); log.warn('faults: ' + msg); };

        function doScan() {
            if (work) return;
            work = 'scan'; msg = ''; seen = 0; open('faults');
            scanner.scan((a, n) => { seen = n; }).then((units) => {
                if (!units.length) { msg = 'No control unit answered. Turn the ignition on'; return; }
                scan = { at: Date.now(), units }; store('scan.json', scan);
                log.info('scan: ' + units.length + ' units answered');
            }).catch(failed).then(() => { work = null; });
        }
        function doClear(u) {
            if (work) return;
            work = 'clear'; msg = '';
            scanner.clear(u.addr).then((left) => {
                u.codes = left; store('scan.json', scan);
                msg = left.length ? count(left.length, 'code came back', 'codes came back') + ' in ' + unitName(u.addr) : (done = unitName(u.addr) + ' has no codes now');
                code = detail = null; if (!left.length) unit = null;
            }).catch(failed).then(() => { work = null; });
        }
        function show(u, k) {
            unit = u; code = k; detail = null; look.reset();
            if (work) return;
            const mine = detail = { list: undefined };
            work = 'kept';
            scanner.kept(u.addr, k.code).then((l) => { mine.list = l; }).catch((e) => { mine.list = null; failed(e); }).then(() => { work = null; });
        }

        /* ---------- pages ---------- */
        const when = (t) => { const d = new Date(t), n = new Date(), two = (v) => ('0' + v).slice(-2); return (d.toDateString() === n.toDateString() ? 'today' : d.getDate() + '/' + two(d.getMonth() + 1)) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()); };
        function drawFaults() {
            const cv = look.cv, x = look.mx + 30, list = unit ? unit.codes.map((k) => ({ u: unit, k })) : all(), n = list.length, busy = work === 'scan';
            const big = busy ? seen : scan ? n : null, right = 330;
            look.t(busy ? 'Scanning' : unit ? unitName(unit.addr) : 'Fault codes', x, 44, 18, HEAD);
            look.t(big === null ? '--' : big, x, 146, 110, busy || big === null ? TEXT : n ? WARN : GO, { font: 'light' });
            const sub = busy ? 'units have answered' : !scan ? 'Not scanned yet' : unit ? (n === 1 ? 'code in this unit' : 'codes in this unit') : n ? (n === 1 ? 'code in ' : 'codes in ') + faulty().length + ' of ' + scan.units.length + ' units' : 'No codes in ' + scan.units.length + ' units';
            look.fit(sub, x, 180, 18, TEXT, 280);
            look.wrap(msg || (busy ? 'Keep the ignition on' : scan ? 'Last scan ' + when(scan.at) : 'Turn the ignition on, then scan'), x, 208, 16, msg && msg !== done ? WARN : DIM, 270, 21, 4);
            const lx = look.mx + right, lw = look.cw - right - 30;
            look.fit(unit ? 'Codes in ' + unitName(unit.addr) : 'All codes', lx, 38, 16, DIM, lw); cv.fillRect(lx, 47, lw, 1, HLINE);
            look.rows(list.length, 48, 66, (i, y) => {
                const { u, k } = list[i], e = explain(u.addr, k.code), s = active(k) ? 'Active' : k.status & 0x08 ? 'Stored' : 'Pending';
                cv.fillRect(lx, y + 9, 6, 48, active(k) ? WARN : OFF); cv.fillRect(lx, y + 65, lw, 1, LINE);
                look.fit(e.text, lx + 22, y + 29, 19, TEXT, lw - 110); look.fit(k.code + ', ' + unitName(u.addr), lx + 22, y + 51, 16, DIM, lw - 110);
                look.t(s, lx + lw, y + 39, 16, active(k) ? WARN : DIM, { align: 'right' });
                return { key: 'code-' + u.addr + '-' + k.code, run: () => { look.full = false; page = 'faults'; show(u, k); } };
            });
        }
        function drawCode() {
            const cv = look.cv, e = explain(unit.addr, code.code), x = look.mx + 30, w0 = look.cw - 60;
            look.fit(code.code + ', ' + unitName(unit.addr), x, 44, 18, HEAD, w0);
            let y = look.wrap(e.text, x, 88, 34, TEXT, w0, 40, 2);
            look.t(stateOf(code), x, y - 6, 16, active(code) ? WARN : DIM);
            y = look.wrap(e.means, x, y + 34, 18, TEXT, w0, 24, 4);
            look.t('What to do', x, y + 16, 16, DIM);
            look.wrap(e.todo, x, y + 42, 18, TEXT, w0, 24, 3);
        }
        function panelFaults() {
            if (code) {
                const rows = BITS.map((b) => ({ key: 'bit' + b[0], label: b[1], note: code.status & b[0] ? 'Yes' : 'No' })), l = detail && detail.list;
                if (l && l.length) l.forEach((r) => rows.push({ key: 'rec' + r.record, label: 'Kept value ' + ('000' + r.did.toString(16).toUpperCase()).slice(-4), about: r.data || 'Empty' }));
                else rows.push({ key: 'rec', label: 'Kept values', about: detail && l === undefined ? 'Reading' : l ? 'The unit kept none with this code' : 'Not read', warn: false });
                look.head(['Faults', code.code], () => { code = detail = null; look.reset(); });
                look.list(rows, null);
                return;
            }
            if (unit) {
                const no = scanner.notReady(), off = !!no || !!work;
                look.head(['Faults', unitName(unit.addr)], () => { unit = null; look.reset(); });
                look.list(unit.codes.map((k) => ({ key: 'k' + k.code, label: explain(unit.addr, k.code).text, about: k.code + ', ' + stateOf(k).toLowerCase(), more: true, run: () => show(unit, k) }))
                    .concat([{ key: 'clear', label: work === 'clear' ? 'Clearing' : 'Clear these codes', about: no || 'They come back if the fault is still there', warn: !!no, off, run: () => { const u = unit; ask = { title: 'Clear ' + count(u.codes.length, 'code', 'codes') + ' in ' + unitName(u.addr) + '?', text: 'Codes come back if the fault is still there. Keep the car parked with the engine off.', yes: 'Clear', run: () => doClear(u) }; look.full = false; } }]));
                return;
            }
            look.head(['Faults']);
            const f = faulty(), refused = scan ? scan.units.filter((u) => u.refused).length : 0;
            look.list([{ key: 'scan', label: work === 'scan' ? 'Scanning' : 'Scan all units', about: work === 'scan' ? count(seen, 'unit has', 'units have') + ' answered' : scan ? 'Last scan ' + when(scan.at) + ', ' + count(scan.units.length, 'unit', 'units') : 'Reads every control unit', off: !!work, lit: work === 'scan', run: doScan }]
                .concat(f.map((u) => ({ key: 'u' + u.addr, label: unitName(u.addr), about: count(u.codes.length, 'code', 'codes'), more: true, run: () => { unit = u; look.reset(); } })))
                .concat(refused ? [{ key: 'refused', label: 'Not readable', about: count(refused, 'unit', 'units') + ' refused to say', warn: true }] : []));
        }
        function drawCheck() {
            const l = data.messages, x = look.mx + 30, cv = look.cv;
            look.t(l === null ? 'Check Control' : count(l.length, 'message', 'messages'), x, 44, 18, HEAD);
            if (!l || !l.length) { look.t(l ? 'No messages' : 'Waiting for the car', x, 92, 30, TEXT, { font: 'light' }); look.fit(l ? 'The instrument cluster shows no Check Control messages' : 'The instrument cluster has not answered yet', x, 120, 16, DIM, look.cw - 60); return; }
            look.rows(l.length, 58, 92, (i, y) => {
                const m = l[i], c = m.colour === 'RED' ? LOOK.CRIT : m.colour === 'YELLOW' || m.colour === 'ORANGE' ? WARN : TEXT;
                cv.polyline([[x + 28, y + 24], [x + 53, y + 68], [x + 3, y + 68], [x + 28, y + 24]], 2.4, c); cv.polyline([[x + 28, y + 39], [x + 28, y + 54]], 2.6, c); cv.polyline([[x + 28, y + 59], [x + 28, y + 62]], 2.6, c);
                look.fit(m.name, x + 78, y + (m.about ? 42 : 56), 28, TEXT, look.cw - 138, { font: 'light' });
                if (m.about) look.fit(m.about, x + 78, y + 68, 16, DIM, look.cw - 138);
                cv.fillRect(x, y + 91, look.cw - 60, 1, LINE);
            });
        }
        const tint = (c) => (c === 'RED' ? LOOK.CRIT : c === 'YELLOW' || c === 'ORANGE' ? WARN : HEAD);
        function drawService() {
            const l = data.service, x = look.mx + 30, w0 = look.cw - 60, cv = look.cv;
            look.t('Service requirements', x, 44, 18, HEAD); cv.fillRect(x, 56, w0, 1, HLINE);
            if (!l || !l.length) { look.t(l ? 'Nothing listed' : 'Waiting for the car', x, 104, 30, TEXT, { font: 'light' }); return; }
            look.rows(l.length, 57, 60, (i, y) => {
                const s = l[i], bw = w0 - 230 - 270;
                look.fit(s.name, x, y + 36, 19, TEXT, 220);
                if (s.left !== null) { cv.fillRect(x + 230, y + 27, bw, 8, LINE); cv.fillRect(x + 230, y + 27, bw * s.left / 100, 8, tint(s.colour)); }
                look.fit(s.due, x + w0, y + 36, 16, s.colour === 'RED' || s.colour === 'YELLOW' ? WARN : DIM, 255, { align: 'right' });
                cv.fillRect(x, y + 59, w0, 1, LINE);
            });
        }
        function panelOptions() {
            const back = (p) => () => { page = p; look.reset(); };
            if (page === 'config') { look.head(['Options', 'Configuration'], back('options')); look.list([{ key: 'side', label: 'Driver side', note: opts.lhd ? 'Left' : 'Right', more: true, run: back('side') }]); return; }
            if (page === 'side') { look.head(['Configuration', 'Driver side'], back('config')); look.list([[false, 'Right', 'Menu on the right, for right-hand drive'], [true, 'Left', 'Menu on the left, for left-hand drive']].map((o) => ({ key: 'side' + o[1], label: o[1], about: o[2], box: true, on: opts.lhd === o[0], run: setOpt('lhd', o[0]) }))); return; }
            look.head(['Options']);
            look.list([{ key: 'scanOpen', label: 'Scan when opened', about: 'Reads all units when you open the app', box: true, on: opts.scanOpen, run: setOpt('scanOpen', !opts.scanOpen) },
                rp && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: rp.on, run: () => rp.set(!rp.on) },
                { key: 'config', label: 'Configuration', about: 'Driver side', more: true, run: back('config') }].filter(Boolean));
        }
        const TOPS = { config: 'options', side: 'options' };
        function draw(cv) {
            const top = TOPS[page] || page;
            look.quiet = !!ask;         // (under a question nothing else can be pressed)
            look.begin(cv, top);
            if (top === 'cc') drawCheck(); else if (top === 'service') drawService(); else if (code) drawCode(); else drawFaults();
            if (top === 'faults') panelFaults();
            else if (top === 'options') panelOptions();
            else if (top === 'cc') { look.head(['Check Control']); const l = data.messages; look.list(l && l.length ? l.map((m, i) => ({ key: 'm' + i, label: m.name, about: m.about })) : [{ key: 'none', label: l ? 'No messages' : 'Waiting for the car', about: l ? 'Nothing to check' : '' }]); }
            else { look.head(['Service']); const l = data.service; look.list(l && l.length ? l.map((s, i) => ({ key: 's' + i, label: s.name, about: s.due, warn: s.colour === 'RED' || s.colour === 'YELLOW' })) : [{ key: 'none', label: l ? 'Nothing listed' : 'Waiting for the car' }]); }
            look.hide();
            if (ask) { const a = ask; look.popup(a, (yes) => { ask = null; if (yes) a.run(); }); } else look.flip();
            look.end();
        }

        const render = () => { const cv = ctx.canvas(LOOK.W, LOOK.H).clear('#000000'); draw(cv); return ui.image('MAIN_GFX', cv); };
        ctx.onTouch((p, x) => { if (p === 1 || p === 'down') look.down(x); });
        ctx.onScroll((dy) => look.scroll(dy));
        let visible = false;
        const shown = (v) => { if (v === visible) return; visible = v; if (!v) ask = null; else if (opts.scanOpen) doScan(); };
        ui.onVisible((name, v) => { if (name === 'MAIN') shown(v); });
        shown(ui.isVisible ? !!ui.isVisible('MAIN') : false);
        ctx.loop('MAIN', 15, render);
        Promise.resolve(render()).then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + (e && e.stack || e)));
    },
});

'use strict';
/**
 * Car Lab - a test bench for the car's hooks, to find out what an app could use before one is written.
 *
 *   Collect   every check in one go into one report; a guided test (do this, see which signals move); a recorder;
 *             a wheel and pedals test (wheeltest.js), parked, with the engine off and with it on,
 *             a sound test (soundtest.js): one quiet beep on a press, parked, nothing recorded
 *   Signals   every readable signal in the manifest, live: does it answer, its value, how often it changes
 *   Lights    the interior lights fitted; light one for 10 s, find out where each is, or hold the seats' for 10 min
 *   Car       the head unit; which control units answer; what its software knows (interfaces, the ones no known app
 *             uses first); what apps may reach; would a USB 4G stick give internet (modem.js); touch and controller
 *   Options   the report, and the side the driver sits on
 *
 * It reads, with one exception: the interior lights' timed colour. That needs the car standing (a fresh speed of 0),
 * the page's own tick (5 min), and each module goes back to the car's colour by itself, at most a minute later.
 * Diagnostics only go through IterioDev Comfort (comfort.js says why). "Save report" writes data/car-lab-report.json.
 */
const fs = require('fs'), path = require('path');
const mgu = require('./kit/mgu');
const { plainPages, SIZES } = require('./kit/qrlog'), qr = require('./kit/qr');
const { ECU } = require('./kit/ecus');
const SIG = require('./siglist');
const L = require('./lights'), CAT = require('./catalogue'), probes = require('./probes'), tailnet = require('./tailnet'), widgetlook = require('./widgetlook'), SHARE = require('./share');
const LOOK = require('./look'), modem = require('./modem');
const fonts = require('./kit/fonts'), carfont = require('./carfont');
const hmiicons = require('./hmiicons');
const comfort = require('./comfort'), deep = require('./deep'), STEPS = require('./steps'), WT = require('./wheeltest'), SOUND = require('./soundtest');

// the factory screens' kind of type (Hind, free) in place of the kit's
Object.assign(fonts.alias, { label: 'hind', light: 'hindl', bold: 'hind', num: 'hind' });

const themes = require('./kit/themes');
themes.theme = () => themes.THEMES.m8;      // one look, also where an older version left another theme in the settings

const GO = LOOK.GO, MENU = [['collect', 'Collect'], ['signals', 'Signals'], ['lights', 'Lights'], ['car', 'Car'], ['options', 'Options']];
// a few of BMW's own icons: may an app read them from the car (for the report)
const ICONS = ['HardDriveSave', 'DriveData', 'InteriorLighting', 'MyVehicleSettings', 'ListOfDevices', 'RemoteController', 'Information', 'NetworkStrength4', 'Settings'];
const STEP_MS = 12000, REC_MAX_MS = 60 * 60000, REC_MAX_BYTES = 30e6;
const UNLOCK_MS = 5 * 60000, HOLD_MS = 10 * 60000, SECS = 60, RENEW_MS = 40000, SPEED_FRESH_MS = 6000;
// positions, calls, accounts, what plays: shown on the screen, left out of the report
const PRIVATE = /navigation|GPSData|carplay|androidauto|telephony|hmimediastate|personalization|projected/i;
const VIN = /\b[A-HJ-NPR-Z0-9]{17}\b/g;

const short = (id) => id.split('.').pop();
const ago = (ms) => (ms < 1000 ? 'now' : ms < 60000 ? Math.floor(ms / 1000) + ' s' : Math.floor(ms / 60000) + ' min');
/** a signal's value in one line: names of enumerations, numbers to 3 decimals */
function flat(v, depth) {
    if (v === null || v === undefined) return '--';
    if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
    if (typeof v !== 'object') return String(v);
    if (Buffer.isBuffer(v)) return v.length + ' bytes';
    if (typeof v.name === 'string' && 'value' in v) return v.name;
    if ((depth || 0) > 3) return '...';
    if (Array.isArray(v)) return '[' + v.slice(0, 8).map((x) => flat(x, (depth || 0) + 1)).join(', ') + (v.length > 8 ? ', +' + (v.length - 8) : '') + ']';
    return Object.keys(v).slice(0, 12).map((k) => k + ' ' + flat(v[k], (depth || 0) + 1)).join('  ');
}
/** every top-level value of a signal, to see which one moved: the line above is cut short */
function parts(v) {
    const o = {};
    try {
        if (v && typeof v === 'object' && !Array.isArray(v) && !Buffer.isBuffer(v) && !(typeof v.name === 'string' && 'value' in v)) Object.keys(v).slice(0, 120).forEach((k) => { o[k] = flat(v[k], 1).slice(0, 100); });
        else o.value = flat(v).slice(0, 300);
    } catch (e) { o.value = '(unreadable)'; }
    return o;
}
const line = (v) => { let s; try { s = flat(v); } catch (e) { s = '(unreadable)'; } return s.length > 400 ? s.slice(0, 400) : s; };

const LIGHT_RETRY_MS = +process.env.CAR_LAB_RETRY_MS || 4000;
const SELF = /^(crc|alive)|acceleration/i;             // moves all the time

/** the car's own font when this app may read it (the installer puts a copy in the first folder), else the kit's */
const FONT_DIRS = (process.env.CAR_LAB_FONT_DIRS ? process.env.CAR_LAB_FONT_DIRS.split(':') : ['/var/opt/car-fonts', '/usr/share/didui', '/mnt/dataro/dataro2/hmi/common/font', '/var/opt/cluster-render/fonts', '/usr/share']).map((d) => [d, d === '/usr/share' ? 4 : 2]);
const FONT_NAMES = ['BMW_TA_LG.otf', 'BMWTALG.ttf', 'BMWTALG.otf', 'BMW_TA_LG.ttf', 'BMW_TA_RG.otf', 'BMWTARG.ttf', 'BMWTNA_LG.otf', 'BMWTNA_RG.otf'];
function useCarFont(log) {
    try {
        const t = Date.now(); let data = null, f = 'the copy in this package';
        try { data = require('./bmwfont'); } catch (e) { /* a build without it */ }
        if (!data) {
            f = carfont.find(FONT_DIRS, FONT_NAMES, log);
            if (!f) { log.info("the car's font was not found: the app's own is used"); return; }
            data = fs.readFileSync(f);
        }
        fonts.add('car', carfont.bake(carfont.parse(data), [32, 38, 44]));
        Object.assign(fonts.alias, { label: 'car', light: 'car', bold: 'car', num: 'car' });
        log.info("text in the car's font: " + f + ' (' + (Date.now() - t) + ' ms)');
    } catch (e) { log.warn("the car's font: " + (e && e.message || e)); }
}

mgu.run({
    async start(ctx) {
        const { ui, log } = ctx;
        const REPORT = path.join(ctx.dataDir, 'car-lab-report.json');
        useCarFont(log);
        const link = comfort.connect(log);
        let iconsFound = 0;
        let codes = null, page = 'collect', sub = '', picked = null, visible = false, note = '', noteAt = 0, savedAt = 0;
        const ui8 = new LOOK.Look(MENU, (p) => { page = p; frames = []; share.clear(); up(); });
        const say = (s) => { note = s; noteAt = Date.now(); log.info(s); };

        /* ---------- signals ---------- */
        const rows = [];
        SIG.list.forEach((x) => x.f.forEach((f) => rows.push({ i: x.i, f, text: '', n: 0, at: 0, state: 'waiting' })));
        const subs = {}, wheel = WT.create(rows);
        let onlyLive = false, started = false;
        async function startSignals() {
            if (started) return;
            started = true;
            for (const x of SIG.list) {
                const h = {};
                rows.filter((r) => r.i === x.i).forEach((r) => {
                    h[r.f] = (v) => {
                        const s = line(v), all = parts(v), was = r.all || {}, ch = Object.keys(all).filter((k) => all[k] !== was[k]);
                        r.state = 'answers'; wheel.message(r, all, ch); moved(r, s, all, ch); if (ch.length || !r.at) r.n++; r.text = s; r.all = all; r.at = Date.now();
                    };
                });
                try { subs[x.i] = await ctx.signals.watch(x.i, x.n, h, log); } catch (e) { subs[x.i] = { error: String(e) }; }
            }
        }

        /* ---------- guided test: which signals move while one thing is done ---------- */
        let guide = null, noisy = {}, guided = [];
        /* ---------- recorder: every change with its time, one JSON line each ---------- */
        let rec = null, lastRec = null;
        const REC = path.join(ctx.dataDir, 'car-lab-recording.jsonl');
        function moved(r, s, all, ch) {
            const now = Date.now(), k = r.i + '|' + r.f;
            if (guide && guide.running && ch.length) {
                if (guide.step === 0) ch.forEach((f) => { noisy[k + '|' + f] = true; });
                const c = guide.changes[k] || (guide.changes[k] = { r, n: 0, values: {} });
                ch.forEach((f) => {
                    if (guide.step !== 0 && (noisy[k + '|' + f] || SELF.test(f))) return;
                    const l = c.values[f] || (c.values[f] = [r.at && r.all && r.all[f] !== undefined ? r.all[f] : '(first value)']);
                    if (l.length < 8 && l[l.length - 1] !== all[f]) l.push(all[f]);
                });
                c.n++;
            }
            if (rec && ch.length && now - (rec.last[k] || 0) >= 100) {
                rec.last[k] = now;
                const o = {}; ch.forEach((f) => { o[f] = all[f].replace(VIN, '(VIN)'); });
                rec.buf.push(JSON.stringify([now - rec.at, rows.indexOf(r), PRIVATE.test(r.i) ? '(left out)' : o]));
                rec.n++;
            }
        }
        function flush() {
            if (!rec || !rec.buf.length) return;
            const out = rec.buf.join('\n') + '\n'; rec.buf = []; rec.bytes += out.length;
            try { fs.appendFileSync(REC, out); } catch (e) { const why = e.code || e.message; rec = null; say('Recording stopped: ' + why); }
        }
        function stopRec(why) { if (!rec) return; flush(); if (!rec) return; lastRec = { seconds: Math.round((Date.now() - rec.at) / 1000), changes: rec.n, bytes: rec.bytes, file: 'car-lab-recording.jsonl' }; rec = null; say('Recording saved' + (why ? ': ' + why : '')); }
        function toggleRec() {
            if (rec) { stopRec(''); return; }
            try { fs.writeFileSync(REC, JSON.stringify({ at: new Date().toISOString(), fields: rows.map((r) => r.i + '.' + r.f), start: rows.map((r) => (r.at ? clean(r) : null)) }) + '\n'); } catch (e) { say('Cannot record: ' + (e.code || e.message)); return; }
            rec = { at: Date.now(), n: 0, bytes: 0, buf: [], last: {} };
        }
        const recTimer = setInterval(() => { flush(); if (rec && Date.now() - rec.at > REC_MAX_MS) stopRec('one hour is the limit'); else if (rec && rec.bytes > REC_MAX_BYTES) stopRec('the file is full'); }, 2000);
        if (recTimer.unref) recTimer.unref();
        function startStep(i) {
            if (i >= STEPS.length) { guide = null; say('Guided test finished'); save(); share.send('Guided test'); return; }
            guide = { step: i, running: true, till: Date.now() + STEP_MS, changes: {}, result: null };
        }
        const movedList = (g) => Object.keys(g.changes).map((k) => g.changes[k]).filter((c) => Object.keys(c.values).length);
        const said = (c) => Object.keys(c.values).slice(0, 3).map((f) => (f === 'value' ? '' : f + ' ') + c.values[f].slice(-3).join(' > ')).join('   ');
        function endStep() {
            const g = guide; if (!g || !g.running) return;
            g.running = false;
            g.result = movedList(g);
            guided = guided.filter((x) => x.step !== STEPS[g.step]);
            guided.push({ step: STEPS[g.step], changes: g.result.map((c) => ({ signal: c.r.i + '.' + c.r.f, times: c.n, values: PRIVATE.test(c.r.i) ? {} : JSON.parse(JSON.stringify(c.values).replace(VIN, '(VIN)')) })) });
        }
        function guideClock() {
            if (guide && speed !== null && speed > 3) { guide = null; say('Guided test stopped: the car moves'); return; }
            if (guide && guide.running && Date.now() > guide.till) endStep();
        }
        const stateOf = (r) => (r.at ? 'answers' : !subs[r.i] ? 'asking' : subs[r.i].error ? (/no SOME\/IP config/.test(subs[r.i].error) ? 'not on this car' : 'error') : subs[r.i].available ? 'silent' : 'no provider');

        /* ---------- the car's speed, for the one page that writes ---------- */
        let speed = null, speedAt = 0;
        ctx.signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', {
            statusCarSpeed2: (v) => { const k = v && v.speedVehicleCentreOfGravity; if (typeof k === 'number' && k !== 65535) { speed = k * 0.015625; speedAt = Date.now(); } },
        }, log, { pollMs: 2000 });
        const standing = () => speed !== null && speed < 0.5 && Date.now() - speedAt < SPEED_FRESH_MS;

        /* ---------- wheel and pedals: standing and in Park, or it stops ---------- */
        const now1 = (i, f, m) => { const r = rows.find((x) => x.i === i && x.f === f); return r && r.at && r.all ? r.all[m] : undefined; };
        const gear = () => now1('de.bmw.infrastructure.VehicleInformation', 'DataPowerTrain2', 'statusGearSelectionDrive');
        const rpm = () => { const n = Number(now1('de.bmw.infotainment.vehicle.CDS', 'statusEngineSpeed2', 'actualValueRPMEngineCrankshaft')); return isFinite(n) && n < 65535 ? n : null; };
        const parked = () => (!standing() ? 'Only while the car stands still' : gear() !== 'P' ? 'Put the car in Park first' : '');
        /** why this half cannot start; the accelerator is only asked for with the engine off */
        const wheelWhy = (set) => parked() || (rpm() === null ? 'The car does not say if the engine runs' : set === 'off' && rpm() > 0 ? 'Turn the engine off, ignition on' : set === 'on' && !(rpm() > 0) ? 'Start the engine first, outdoors' : '');
        const wheelTimer = setInterval(() => {
            const r = wheel.run; if (!r) return;
            const w = !visible ? 'the app was left' : parked() ? 'the car is not in Park or may move' : r.set === 'off' && rpm() > 0 ? 'the engine started' : '';
            if (w) { wheel.stop(); say('Test stopped: ' + w); return; }
            wheel.clock(); if (!wheel.run) { ui8.reset(); say('Test finished'); save(); share.send('Wheel and pedals'); }
        }, 50);
        if (wheelTimer.unref) wheelTimer.unref();

        /* ---------- sound test: only on a press, standing and in Park, or it stops ---------- */
        const sound = SOUND.create({ signals: ctx.signals, log, line, app: ctx.app, dataDir: ctx.dataDir, folders: ctx.soundFolders, done: (t) => { ui8.reset(); say(t); save(); share.send('Sound test'); } });
        const soundTimer = setInterval(() => {
            const w = !sound.run ? '' : !visible ? 'the app was left' : parked() ? 'the car is not in Park or may move' : '';
            if (w) { sound.stop(); say('Test stopped: ' + w); }
        }, 100);
        if (soundTimer.unref) soundTimer.unref();
        if (ctx.app && ctx.app.on) ctx.app.on('shutdown', () => sound.stop());

        /* ---------- lights ---------- */
        let mods = null, lightMsg = '', reading = false, unlockedTill = 0, hold = null, stopAll = false;
        const lit = new Map();                      // module key -> { m, till }
        const unlocked = () => Date.now() < unlockedTill;
        const why = () => (stopAll ? 'Stop all is on' : !unlocked() ? 'Unlock light tests first' : !standing() ? (speed === null || Date.now() - speedAt >= SPEED_FRESH_MS ? 'No fresh speed from the car, so tests stay off' : 'Only while the car stands') : '');
        async function readLights() {
            if (reading) return;
            reading = true; lightMsg = 'Reading, up to 30 s...';
            const found = [], bad = [];
            for (const b of L.BUSES) {
                // "gateway (25)" is the gateway's own refusal, not the body controller saying there are no lights: asked again
                for (let t = 1; ; t++) {
                    try { L.parse(await link.read(0x40, b.read, 15000), b).forEach((m) => found.push(m)); break; } catch (e) {
                        if (t < 5 && /gateway|no answer/i.test(e.message)) { lightMsg = b.name + ' did not answer, asking again (' + t + ')'; await new Promise((r) => setTimeout(r, LIGHT_RETRY_MS)); continue; }
                        bad.push(b.name + ': ' + e.message + ', asked ' + t + (t === 1 ? ' time' : ' times')); break;
                    }
                }
            }
            reading = false;
            if (found.length || !bad.length) mods = found;
            lightMsg = (found.length ? found.length + ' modules, ' + found.filter((m) => m.seat).length + ' on the seats' : bad.length ? '' : 'No modules answered') + (bad.length ? '  ' + bad.join('; ') : '');
            log.info('lights: ' + lightMsg + ' ' + found.map((m) => m.key + '=' + L.hex(m.loc)).join(' '));
        }
        async function put(m, secs, rgb) {
            if (why()) { say(why()); return false; }
            const dark = m.rgb.every((c) => c < 8);
            try {
                await link.light(m.bus, L.colour(m, rgb || (dark ? [254, 254, 254] : m.rgb), rgb ? 100 : 80, secs));
                lit.set(m.key, { m, till: Date.now() + secs * 1000 });
                return true;
            } catch (e) { say(m.name + ': ' + e.message); return false; }
        }
        /* the finder: each module in bright magenta, and what the person sees */
        let finder = null, seen = {};
        const SEES = ['Seat badge', 'Roof', 'Somewhere else', 'Nothing'], SEEHINT = { 'Seat badge': 'The lit badge in a seat', Roof: 'By the reading lights, front or rear', 'Somewhere else': 'Dash, doors, footwells or the tray', Nothing: 'No light turned pink' };
        async function finderShow() { const f = finder; if (!f || f.busy) return; f.busy = true; await put(f.mods[f.i], 30, [254, 0, 254]); f.busy = false; }
        async function finderNext(answer) {
            const f = finder; if (!f || f.busy) return;
            const m = f.mods[f.i];
            f.busy = true; seen[m.key] = answer;
            if (lit.has(m.key)) { lit.delete(m.key); try { await link.light(m.bus, L.release(m)); } catch (e) { log.warn('release ' + m.key + ': ' + e.message); } }
            f.busy = false;
            if (finder !== f) return;
            if (++f.i >= f.mods.length) { finder = null; say('Light finder finished'); save(); } else finderShow();
        }
        function startFinder() {
            if (why()) { say(why()); return; }
            if (!mods || !mods.length) { say('Read the lights first'); return; }
            finder = { mods: mods.filter((m) => m.seat).concat(mods.filter((m) => !m.seat)), i: 0, busy: false };
            finderShow();
        }
        async function giveBack(reason) {
            hold = null; finder = null;
            const l = Array.from(lit.values()).filter((x) => x.till > Date.now());
            lit.clear();
            if (l.length) say('Lights back to the car: ' + reason);
            for (const x of l) { try { await link.light(x.m.bus, L.release(x.m)); } catch (e) { log.warn('release ' + x.m.key + ': ' + e.message + ' (it ends by itself)'); } }
        }
        async function renew() {
            const h = hold;
            if (!h || h.busy) return;
            h.busy = true;
            let ok = 0;
            for (const m of h.mods) { if (hold !== h) return; if (await put(m, SECS)) ok++; }
            h.busy = false; h.at = Date.now();
            if (hold !== h) { giveBack('stopped'); return; }       // stopped while the last write was on its way
            if (!ok) { giveBack('no module took it'); return; }
            h.ok = ok;
        }
        function toggleHold() {
            if (hold) { giveBack('hold stopped'); return; }
            if (why()) { say(why()); return; }
            const m = (mods || []).filter((x) => x.seat);
            if (!m.length) { say(mods ? 'No seat light modules in the list' : 'Read the lights first'); return; }
            hold = { mods: m, till: Date.now() + HOLD_MS, at: 0, ok: 0 };
            renew();
        }
        const guard = setInterval(() => {
            if ((hold || finder || lit.size) && (stopAll || !standing() || !visible)) giveBack(stopAll ? 'Stop all' : !visible ? 'the app was left' : 'the car moves or its speed is unknown');
            else if (hold && Date.now() > hold.till) giveBack('10 minutes are over');
            else if (hold && hold.at && Date.now() - hold.at > RENEW_MS) renew();
            Array.from(lit.keys()).forEach((k) => { if (lit.get(k).till < Date.now()) lit.delete(k); });
        }, 500);
        if (guard.unref) guard.unref();
        if (ctx.onPanic) ctx.onPanic((on) => { stopAll = !!on; if (on) giveBack('Stop all'); });

        /* ---------- units ---------- */
        let units = null, unitBusy = 0, unitMsg = '';
        async function findUnits() {
            if (unitBusy) return;
            const addr = Object.keys(ECU).map(Number); units = [];
            for (let i = 0; i < addr.length; i++) {
                unitBusy = i + 1; unitMsg = 'Asking ' + (i + 1) + ' of ' + addr.length;
                try { 
                    const u = { a: addr[i], index: (await link.read(addr[i], 0xf150, 1500)).toString('hex').toUpperCase() };
                    units.push(u);
                    try { u.software = (await link.read(addr[i], 0xf101, 2500)).toString('hex').toUpperCase(); } catch (e) { u.software = e.message; }
                } catch (e) {
                    if (/not running|closed/.test(e.message)) { unitMsg = e.message; unitBusy = 0; units = units.length ? units : null; return; }
                    if (/NRC/i.test(e.message)) units.push({ a: addr[i], index: '', why: e.message });      // it is there, it just refuses this
                }
                if (!visible) { unitMsg = 'Stopped: the app was left'; unitBusy = 0; return; }
            }
            unitBusy = 0; unitMsg = units.length + ' of ' + addr.length + ' known addresses answered';
            log.info('units: ' + units.map((u) => L.hex(u.a) + '=' + (u.index || u.why)).join(' '));
        }

        /* ---------- interfaces ---------- */
        let cat = null, catDone = null, catPart = -1, topic = 0, hits = [], open = null;
        const find = () => { hits = cat ? CAT.search(cat.data, CAT.TOPICS[topic][1], SIG.known) : []; open = null; ui8.reset(); };
        function loadCat() {
            if (catPart >= 0) return catDone;
            catPart = 0;
            return catDone = CAT.load((p) => { catPart = p; }).then((r) => { cat = r; find(); log.info('interfaces: ' + Object.keys(r.data).length + ' from ' + r.from + (r.tried.length ? ' (tried ' + r.tried.join('; ') + ')' : '')); });
        }

        /* ---------- input ---------- */
        const PAD = { x: 30, y: 54, h: 314, get w() { return ui8.cw - 60; } };
        let finger = null, trail = [], events = [];
        const event = (s) => { events.unshift({ s, at: Date.now() }); events = events.slice(0, 9); };
        ctx.signals.watch('de.bmw.infotainment.controlelements.FrontCCU', '1', { statusRotaryEncoderState: (v) => {
            event('Controller  ' + line(v));
            const d = parts(v).frontRotaryEncoderDeflection;
            if ((ui8.lhd ? /^(WEST|1[01]$)/ : /^(OST|[45]$)/).test(d)) ui8.untuck();
        } }, log);
        if (ctx.onTap) ctx.onTap((x) => { if (ui8.inMain(x)) ui8.untuck(); });
        if (ctx.onTouch) ctx.onTouch((ph, x, y) => {
            const px = x - ui8.mx;
            if (ph === 1) ui8.down(x);
            if (ph === 1 && (page !== 'car' || sub !== 'input' || px < PAD.x || px > PAD.x + PAD.w || y < PAD.y || y > PAD.y + PAD.h)) return false;
            if (ph === 1) { trail = []; event('Finger down  ' + Math.round(x) + ', ' + Math.round(y)); }
            finger = ph === 3 ? null : [x, y];
            trail.push([x, y]); if (trail.length > 200) trail.shift();
            if (ph === 3) event('Finger up  ' + Math.round(x) + ', ' + Math.round(y) + '  (' + trail.length + ' points)');
            return true;
        });

        /* ---------- system ---------- */
        let sys = null, places = [], usb = null, sysAt = 0, frames = [];
        function probe() { sysAt = Date.now(); try { sys = probes.system(); places = probes.places(); usb = probes.usb(); } catch (e) { log.warn('probe: ' + e); } }

        /* ---------- 4G stick: looked at every second on its page, else every 5 s ---------- */
        let net = null, netAt = 0; const netLog = [];
        function lookNet() {
            netAt = Date.now();
            try { net = modem.check(); } catch (e) { log.warn('modem: ' + e); net = { steps: [], good: 0, verdict: 'The check failed: ' + e.message, uplink: {}, stick: null }; }
            const s = modem.mark(net), last = netLog[netLog.length - 1];
            if (!last || last.s !== s) { netLog.push({ at: netAt, s }); if (netLog.length > 60) netLog.shift(); log.info('4G stick: ' + s); }
            return net;
        }
        const netTimer = setInterval(() => { if (visible && Date.now() - netAt >= (page === 'car' && sub === 'modem' ? 900 : 4900)) lookNet(); }, 1000);
        if (netTimer.unref) netTimer.unref();

        /* ---------- everything in one go ---------- */
        const JOBS = [['Car signals', 'signals'], ['Interior lights', 'lights'], ['Control units', 'units'], ['Car interfaces', 'ifaces'], ['Head unit', 'deep'], ['4G stick', 'modem'], ['Speed test', 'speed'], ['Save the report', 'save']];
        let all = null, around = null, rate = null, tail = null, widgets = null;
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        async function collect() {
            if (all && all.busy) return;
            const a = all = { busy: true, done: {}, at: -1 };
            const run = {
                signals: async () => { await startSignals(); await wait(8000); return rows.filter((r) => r.at).length + ' of ' + rows.length + ' answer'; },
                lights: async () => { await readLights(); return lightMsg; },
                units: async () => { await findUnits(); return unitMsg; },
                ifaces: async () => { await loadCat(); return cat && cat.from ? Object.keys(cat.data).length + ' found' : 'No catalogue this app may read'; },
                deep: async () => { around = await deep.look(); tail = await tailnet.look(); widgets = await widgetlook.look(); probe(); return around.processes.length + ' programs, ' + Object.keys(around.tools).length + ' tools'; },
                modem: async () => { const c = lookNet(); return c.good + ' of 4. ' + c.verdict; },
                speed: async () => { rate = await deep.speed(); return rate.js + ' million steps a second, WebAssembly ' + (rate.wasm || 'failed'); },
                save: async () => { if (!save()) throw new Error(note); return 'Saved'; },
            };
            for (let i = 0; i < JOBS.length; i++) {
                a.at = i;
                try { a.done[JOBS[i][1]] = await run[JOBS[i][1]](); } catch (e) { a.done[JOBS[i][1]] = 'Failed: ' + (e.message || e); log.warn(JOBS[i][0] + ': ' + e); }
            }
            a.busy = false; a.at = JOBS.length;
            share.send('Collect everything');
        }
        /** the signals a fuller build would ask for, checked against this car's own list */
        const fit = () => (cat && cat.from ? SIG.want.map((w) => { const p = w.split('|'), m = cat.data[p[0]]; return { signal: p[0] + '.' + p[1], here: !m ? 'no interface' : !m[p[1]] ? 'no such signal' : 'yes ' + m[p[1]].slice(2) }; }) : null);

        /* ---------- report ---------- */
        const clean = (r) => (PRIVATE.test(r.i) ? (r.at ? '(answers, value left out)' : '') : r.text.replace(VIN, '(VIN)'));
        function report() {
            return {
                app: 'car_lab ' + ctx.spec.version, set: SIG.set, at: new Date().toISOString(),
                signals: rows.map((r) => ({ iface: r.i, field: r.f, state: stateOf(r), changes: r.n, value: clean(r) })),
                errors: Object.keys(subs).filter((i) => subs[i].error).map((i) => i + ': ' + subs[i].error),
                lights: mods && mods.map((m) => ({ bus: m.bus.name, nad: m.nad, location: L.hex(m.loc), name: m.name, rgb: m.rgb, bright: m.bright, faults: m.faults, seen: seen[m.key] })), lightsNote: lightMsg,
                units: units && units.map((u) => ({ address: L.hex(u.a), name: ECU[u.a], index: u.index, software: u.software, why: u.why })), unitsNote: unitMsg,
                interfaces: cat && { from: cat.from, tried: cat.tried, count: Object.keys(cat.data).length, data: cat.data, instances: cat.data[CAT.INSTANCES], zeroIds: cat.data[CAT.ZERO] },
                fit: fit(), guided, wheelTest: wheel.report(), sound: sound.report(), recording: lastRec, headUnit: around, tailnet: tail, widgets, speedTest: rate, collected: all && all.done, system: sys, places, usb, modem: Object.assign({}, lookNet(), { log: netLog.map((e) => new Date(e.at).toISOString() + ' ' + e.s) }), icons: iconsFound + ' of ' + ICONS.length, fps: fps(), input: events.map((e) => e.s),
            };
        }
        function save() {
            probe();
            try { fs.writeFileSync(REPORT + '.tmp', JSON.stringify(report()).replace(VIN, '(VIN)')); fs.renameSync(REPORT + '.tmp', REPORT); savedAt = Date.now(); say('Report saved'); return true; } catch (e) { say('Report not saved: ' + (e.code || e.message)); return false; }
        }
        function summary() {
            const a = rows.filter((r) => r.at), out = ['Car Lab ' + ctx.spec.version + ' (' + SIG.set + ')', 'Signals: ' + a.length + ' of ' + rows.length + ' answer'];
            rows.filter((r) => !r.at).forEach((r) => out.push('- ' + short(r.i) + '.' + r.f + ': ' + stateOf(r)));
            out.push('', 'Lights: ' + lightMsg); (mods || []).forEach((m) => out.push(m.bus.name + ' ' + m.nad + ' ' + L.hex(m.loc) + ' ' + m.name + (seen[m.key] ? ' SEEN AS ' + seen[m.key] : '') + (m.faults.length ? ' FAULT ' + m.faults.join(', ') : '')));
            out.push('', 'Units: ' + unitMsg); (units || []).forEach((u) => out.push(L.hex(u.a) + ' ' + ECU[u.a] + ' ' + (u.index || u.why)));
            guided.forEach((g) => out.push('Step: ' + g.step + ': ' + (g.changes.map((c) => short(c.signal.replace(/\.[^.]*$/, '')) + '.' + short(c.signal)).join(', ') || 'nothing')));
            ['off', 'on'].forEach((k) => { if (wheel.done(k)) wheel.verdict(k).forEach((v) => out.push('Engine ' + k + ', ' + v[0] + ': ' + v[1])); });
            sound.results.forEach((r) => out.push('Sound, ' + r.name + ': ' + r.verdict));
            if (rate) out.push('Speed: ' + rate.js + ' JS, ' + rate.wasm + ' wasm');
            if (cat) out.push('', 'Interfaces: ' + Object.keys(cat.data).length + ' from ' + cat.from);
            if (net) { out.push('', '4G stick: ' + net.verdict); net.steps.forEach((x) => out.push('- ' + x.q + ': ' + x.a)); }
            if (tail) out.push('Tailscale proxy: ' + tail.verdict);
            places.forEach((p) => out.push(p.name + ': ' + p.state)); (usb || []).forEach((u) => out.push('USB ' + u.name + ' ' + u.id + ', ' + u.kind + ', ' + u.open));
            return out.join('\n');
        }

        /* ---------- the maker's own car sends what Save report writes ---------- */
        const share = SHARE.create(ctx.reports, (what) => ({ title: 'Car Lab ' + ctx.spec.version + ': ' + what, summary: summary().replace(VIN, '(VIN)'), report: JSON.parse(JSON.stringify(report()).replace(VIN, '(VIN)')) }), say);

        /* ---------- drawing: look.js has the style, each page here says what is in it ---------- */
        const { TEXT, DIM, HEAD, LINE, FIELD, OFF, WARN, CRIT } = LOOK;
        const OPTS = path.join(ctx.dataDir, 'options.json');
        try { ui8.lhd = !!JSON.parse(fs.readFileSync(OPTS, 'utf8')).lhd; } catch (e) { /* right-hand drive */ }
        const fps = () => { const n = frames.length; return n > 5 ? Math.round((n - 1) * 1000 / Math.max(1, frames[n - 1] - frames[0])) : null; };
        const up = () => { sub = ''; codes = null; open = null; picked = null; ui8.reset(); };
        const into = (s) => () => { sub = s; ui8.reset(); if (s === 'ifaces') loadCat(); };
        const saved = () => (savedAt ? 'Saved ' + (Date.now() - savedAt < 60000 ? 'just now' : ago(Date.now() - savedAt) + ' ago') : 'Not saved yet');
        const saveRow = () => ({ key: 'save', label: 'Save report', about: saved(), run: save });

        function drawCollect() {
            guideClock();
            if (guide) { drawGuide(); return; }
            if (codes) { drawCodes(); return; }
            if (sub === 'wheel') { drawWheel(); return; }
            if (sub === 'sound') { drawSound(); return; }
            const busy = !!(all && all.busy), n = all ? Object.keys(all.done).length : 0;
            ui8.title(n + ' of ' + JOBS.length + ' done', busy ? 'Keep this app open' : n === JOBS.length ? 'The report is saved' : '', n / JOBS.length);
            ui8.table(JOBS.map((j, i) => {
                const d = all && all.done[j[1]], now = busy && all.at === i;
                return { name: j[0], now, c: now ? TEXT : d === undefined || d === null ? OFF : /^Failed|not running|no answer/i.test(d) ? CRIT : GO,
                    s: now ? (j[1] === 'units' ? unitMsg : j[1] === 'ifaces' && catPart >= 0 ? 'Reading, ' + Math.round(catPart * 100) + ' %' : 'Working...') : d || 'Not done yet' };
            }), (q) => { ui8.dot(q.c); ui8.cell(q.name, 56, 270, TEXT); ui8.cell(q.s, 280, 808, q.now ? TEXT : DIM); }, { lit: (q) => q.now });
            ui8.head(['Collect']);
            ui8.list([
                { key: 'Collect everything', label: 'Collect everything', about: busy ? 'Working, about two minutes' : 'Runs every check, about two minutes', off: busy, lit: busy, run: collect },
                { key: 'Guided test', label: 'Guided test', about: !standing() ? 'Only while the car stands still' : guided.length ? guided.length + ' of ' + STEPS.length + ' steps done' : 'Do one thing at a time, see what moves', more: true, off: busy || !standing(), run: () => { noisy = {}; guided = []; ui8.reset(); startStep(0); } },
                { key: 'wheel', label: 'Wheel and pedals', about: 'Could they steer a game while parked', more: true, off: busy, run: into('wheel') },
                { key: 'sound', label: 'Sound test', about: 'Can an app play a sound', more: true, off: busy, run: into('sound') },
                { key: 'rec', label: 'Record signals', about: rec ? 'Recording, ' + ago(Date.now() - rec.at) + ', ' + rec.n + ' changes' : lastRec ? lastRec.changes + ' changes in ' + ago(lastRec.seconds * 1000) : 'Records a drive, up to an hour', box: true, on: !!rec, run: toggleRec },
                saveRow(), share.row(),
                { key: 'qr', label: 'Show report as a code', about: 'Read it with your phone', more: true, run: () => { codes = { list: plainPages(summary(), 'large', 'Car Lab ' + ctx.spec.version), i: 0, done: {} }; ui8.reset(); } },
            ].filter(Boolean));
        }
        /** the report's text as codes for a phone: whole screen pixels (half a unit) per square, so a reader sees no seams */
        function drawCodes() {
            const c = codes, q = c.done[c.i] || (c.done[c.i] = qr.encode(c.list[c.i], { version: SIZES.large.version, ecl: 'L' })), n = q.size + 8, k = Math.floor(652 / n) / 2, side = n * k;
            const x0 = ui8.mx + Math.round((ui8.cw - side) / 2), y0 = 40 + Math.round((LOOK.H - 40 - side) / 2), cv = ui8.cv, turn = (d) => () => { c.i += d; };
            ui8.title('Code ' + (c.i + 1) + ' of ' + c.list.length, 'Point your phone camera at it');
            cv.fillRect(x0, y0, side, side, '#ffffff');
            for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size;) { if (!q.get(x, y)) { x++; continue; } let e = x; while (e < q.size && q.get(e, y)) e++; cv.fillRect(x0 + (x + 4) * k, y0 + (y + 4) * k, (e - x) * k, k, '#000000'); x = e; }
            ui8.head(['Collect', 'Report as a code'], () => { codes = null; });
            ui8.list([{ key: 'qr-next', label: 'Next code', about: c.i + 1 < c.list.length ? 'Scan each one in turn' : 'This is the last one', off: c.i + 1 >= c.list.length, run: turn(1) }, { key: 'qr-prev', label: 'Previous code', about: 'Go back one', off: !c.i, run: turn(-1) }]);
        }
        function drawGuide() {
            const g = guide, left = Math.max(0, Math.ceil((g.till - Date.now()) / 1000)), l = g.running ? movedList(g) : g.result, stop = () => { guide = null; ui8.reset(); save(); if (guided.length) share.send('Guided test'); };
            const go = (i) => () => { ui8.reset(); startStep(i); };
            ui8.title('Step ' + (g.step + 1) + ' of ' + STEPS.length, g.running ? left + ' s left' : l.length ? l.length + (l.length === 1 ? ' signal moved' : ' signals moved') : 'No signal moved', g.running ? left * 1000 / STEP_MS : 0);
            ui8.fit(STEPS[g.step], ui8.mx + 30, 80, 22, TEXT, ui8.cw - 60);
            ui8.cv.fillRect(ui8.mx + 15, 103, ui8.cw - 30, 1, LINE);
            ui8.table(l, (c) => { ui8.cell(short(c.r.i) + '.' + c.r.f, 30, 400, TEXT); ui8.cell(said(c), 410, 808, DIM); }, { from: 104 });
            ui8.head(['Collect', 'Guided test'], stop);
            ui8.list(g.running ? [{ key: 'Done', label: 'Done', about: 'I have done it', run: endStep }, { key: 'Skip', label: 'Skip', about: 'Go to the next step', run: go(g.step + 1) }, { key: 'Stop', label: 'Stop', about: 'Ends the test and saves the report', run: stop }]
                : [{ key: 'Next', label: 'Next', about: g.step + 1 < STEPS.length ? STEPS[g.step + 1] : 'Finish and save the report', lit: true, run: go(g.step + 1) }, { key: 'Again', label: 'Again', about: 'Repeat this step', run: go(g.step) }, { key: 'Stop', label: 'Stop', about: 'Ends the test and saves the report', run: stop }]);
        }
        /** the wheel's angle as a bar from the middle; 90 degrees to each side, or 10 with the engine off */
        function drawAngle(y, wide) {
            const d = wheel.degrees(), x = ui8.mx + 30, w = ui8.cw - 60, mid = x + w / 2, f = d ? Math.max(-1, Math.min(1, -d.deg / wide)) : 0, cv = ui8.cv;
            cv.fillRect(x, y, w, 8, LINE); if (d) cv.fillRect(f < 0 ? mid + f * w / 2 : mid, y, Math.abs(f) * w / 2, 8, HEAD);
            cv.fillRect(mid - 0.5, y - 6, 1, 20, DIM); if (d) cv.fillRect(mid + f * w / 2 - 2, y - 8, 4, 24, TEXT);
        }
        function drawWheel() {
            if (wheel.run && wheel.run.phase === 'ask') ui8.full = false;      // the answers are in the panel
            const r = wheel.run, home = () => { wheel.stop(); sub = ''; ui8.reset(); };
            if (r) {
                const st = r.steps[r.i], l = wheel.left(), d = wheel.degrees(), stop = () => { wheel.stop(); ui8.reset(); save(); share.send('Wheel and pedals'); };
                ui8.title('Step ' + (r.i + 1) + ' of ' + r.steps.length, r.phase === 'ready' ? 'Get ready, ' + l.s : r.phase === 'go' ? l.s + ' s left' : '', r.phase === 'go' ? 1 - l.f : 0);
                ui8.wrap(r.phase === 'ask' ? st.ask : st.t, ui8.mx + 30, 96, 26, r.phase === 'ready' ? DIM : TEXT, ui8.cw - 60, 34, 2);
                if (r.phase !== 'ask') ui8.fit(r.phase === 'ready' ? 'Wait' : 'Now', ui8.mx + 30, 186, 22, r.phase === 'ready' ? DIM : GO, 300);
                ui8.t(d ? d.deg.toFixed(1) + '°' : 'No steering angle yet', ui8.mx + 30, 280, 22, d ? TEXT : DIM);
                drawAngle(306, r.set === 'off' ? 10 : 90);
                ui8.head(['Collect', 'Wheel and pedals'], stop);
                const say3 = (a, about) => ({ key: a, label: a, about, run: () => wheel.answer(a) });
                ui8.list(r.phase === 'ask' ? [say3('Yes', 'It did its normal job too'), say3('No', 'Nothing else happened'), say3('Not sure', 'Go to the next step')]
                    : [{ key: 'Again', label: 'Again', about: 'Start this step over', run: wheel.again }, { key: 'Skip', label: 'Skip', about: 'Go to the next step', run: wheel.skip }, { key: 'Stop', label: 'Stop', about: 'Ends the test and saves the report', run: stop }]);
                return;
            }
            const d = wheel.degrees(), br = wheel.value(WT.DSC, 'StabilizationManagement', 'statusBrakingDriver'), pa = wheel.value(WT.FES, 'operationPaddleSwitch'), pe = wheel.value(WT.PEDAL, 'AngleAcceleratorPedal', 'actualValueAngleAcceleratorPedal');
            const per = (x) => (x ? wheel.rate(x.r) + ' a second' : '--'), any = wheel.done('off') + wheel.done('on');
            const live = [['Steering wheel', d ? d.deg.toFixed(2) + '°' : null, per(d)], ['Brake', br && String(br.v), per(br)], ['Paddles', pa && pa.v, per(pa)], ['Accelerator', pe && (pe.v === undefined ? null : Math.round(pe.v * 0.25) / 10 + ' %'), per(pe)], ['Engine', rpm() === null ? null : rpm() > 0 ? 'On' : 'Off', '']].map((x) => ({ n: x[0], v: x[1] === null || x[1] === undefined ? 'Nothing yet' : x[1], r: x[2], c: x[1] === null || x[1] === undefined ? OFF : GO }));
            const res = []; ['off', 'on'].forEach((k) => { if (wheel.done(k)) wheel.verdict(k).forEach((v) => res.push({ n: v[0], v: v[1], r: 'Engine ' + k, c: v[2] === null ? OFF : v[2] ? GO : CRIT })); });
            ui8.title(any ? 'Results' : 'Live now', any ? 'Live values are below them' : '');
            ui8.table(res.concat(live), (q) => { ui8.dot(q.c); ui8.cell(q.n, 56, 250, TEXT); ui8.cell(q.v, 260, 680, q.c === OFF ? DIM : TEXT); ui8.cell(q.r, 690, 808, DIM, true); });
            ui8.head(['Collect', 'Wheel and pedals'], home);
            const row = (k, label, about) => { const w = wheelWhy(k), n = wheel.done(k), all = WT.SETS[k].length; return { key: 'wheel-' + k, label, about: w || (n ? n + ' of ' + all + ' steps done' : about), more: true, off: !!w, run: () => { ui8.reset(); wheel.start(k); } }; };
            ui8.list([row('off', 'Engine off test', 'Small wheel movements, about a minute'), row('on', 'Engine on test', 'Wheel, brake, paddles and buttons'), saveRow()], 'Keep the car in Park. With the engine on, be outdoors and leave the accelerator alone.');
        }
        function drawSound() {
            const r = sound.run, l = sound.results, why = parked(), n = SOUND.TRIES.length;
            if (r) {
                if (r.phase === 'ask') ui8.full = false;      // the answers are in the panel
                const stop = () => { sound.stop(); ui8.reset(); save(); share.send('Sound test'); };
                ui8.title('Sound ' + (r.i + 1) + ' of ' + n, r.phase === 'listen' ? 'Listen' : r.phase === 'ask' ? '' : 'Getting ready');
                ui8.wrap(r.phase === 'ask' ? 'Did you hear it?' : SOUND.TRIES[r.i].name, ui8.mx + 30, 96, 26, r.phase === 'play' ? DIM : TEXT, ui8.cw - 60, 34, 2);
                ui8.head(['Collect', 'Sound test'], stop);
                ui8.list((r.phase === 'ask' ? [{ key: 'Yes', label: 'Yes', about: r.i + 1 < n ? 'Goes to the next sound' : 'Ends the test and saves the report', run: () => sound.answer(true) }, { key: 'No', label: 'No', about: r.i + 1 < n ? 'Goes to the next sound' : 'Ends the test and saves the report', run: () => sound.answer(false) }, { key: 'Again', label: 'Play it again', about: 'The same sound once more', run: sound.again }] : [])
                    .concat({ key: 'Stop', label: 'Stop', about: 'Ends the test and saves the report', run: stop }));
                return;
            }
            ui8.title(l.length ? 'Results' : 'Not done yet', '');
            if (l.length) ui8.table(l, (q) => { ui8.dot(q.heard ? GO : CRIT); ui8.cell(q.name, 56, 330, TEXT); ui8.cell(q.verdict, 340, 808, DIM); });
            else ui8.say(['Plays a short, quiet beep and asks if you heard it.', 'There are two sounds. The first takes the place of your music for a moment, the second plays over it.', 'The microphone is not used.']);
            ui8.head(['Collect', 'Sound test'], () => { sub = ''; ui8.reset(); });
            ui8.list([{ key: 'play', label: 'Play the beep', about: why || (l.length ? 'Starts again from the first sound' : 'Two sounds, under a minute'), off: !!why, run: () => { ui8.reset(); sound.start(); } }, saveRow()], 'Keep the car in Park, with the volume where you normally have it.');
        }
        const TINT = { answers: GO, silent: WARN, error: CRIT }, cap = (s) => s[0].toUpperCase() + s.slice(1);
        function drawSignals() {
            const a = rows.filter((r) => r.at).length, l = onlyLive ? rows.filter((r) => r.at) : rows, now = Date.now();
            ui8.title(a + ' of ' + rows.length + ' answer', onlyLive ? 'Only those that answer' : 'Tap one to see all of it', a / rows.length);
            if (!l.length) ui8.say(['Nothing has answered yet.']);
            ui8.table(l, (r) => {
                const st = stateOf(r);
                ui8.dot(TINT[st] || OFF); ui8.cell(r.f, 56, 370, TEXT);
                ui8.cell(r.at ? r.text : cap(st), 380, 730, r.at && now - r.at < 600 ? HEAD : r.at ? TEXT : DIM);
                if (r.at) ui8.cell(ago(now - r.at), 736, 808, DIM, true);
            }, { lit: (r) => r === picked, tap: (r) => ({ key: 'sig-' + r.i + '.' + r.f, run: () => { picked = r; ui8.full = false; } }) });
            if (picked) {
                const r = picked;
                ui8.head(['Signals', r.f], () => { picked = null; });
                let y = ui8.info('Value', r.at ? r.text : cap(stateOf(r)), 40, 6);
                y = ui8.info('Changed', r.at ? r.n + (r.n === 1 ? ' time' : ' times') + ', last ' + (now - r.at < 1000 ? 'now' : ago(now - r.at) + ' ago') : 'Never', y);
                ui8.info('Part of', r.i, y, 2);
                return;
            }
            ui8.head(['Signals']);
            const show = (v) => () => { onlyLive = v; ui8.reset(); };
            ui8.list([{ key: 'all', label: 'All signals', about: rows.length + ' that this app asks for', box: true, on: !onlyLive, lit: !onlyLive, run: show(false) }, { key: 'live', label: 'Only those that answer', about: a + ' so far', box: true, on: onlyLive, lit: onlyLive, run: show(true) }, saveRow()]);
        }
        function drawFinder() {
            const f = finder, m = f.mods[f.i];
            ui8.title('Light ' + (f.i + 1) + ' of ' + f.mods.length, m.bus.name + ', module ' + m.nad, (f.i + 1) / f.mods.length);
            ui8.say([lit.has(m.key) ? 'One light is bright pink now. Where is it?' : f.busy ? 'Lighting it...' : 'It is off again. Press Light it again, or answer.', 'The car calls it ' + m.name + '. Look at the seats, the doors and the roof, front and back.']);
            ui8.head(['Lights', 'Find a light'], () => giveBack('finder stopped'));
            ui8.list(SEES.map((s) => ({ key: s, label: s, about: SEEHINT[s], off: f.busy, run: () => finderNext(s) })).concat([{ key: 'again', label: 'Light it again', about: 'Pink for 30 seconds', off: f.busy, run: finderShow }]));
        }
        function drawLights() {
            if (finder) { drawFinder(); return; }
            const w = why(), min = (t) => Math.max(1, Math.ceil((t - Date.now()) / 60000)) + ' min left', block = !mods ? 'Read the lights first' : w;
            ui8.title(mods ? mods.length + ' lights' : 'Interior lights', mods && !w ? 'Tap one to light it for 10 seconds' : mods ? '' : reading ? lightMsg : '');
            if (!mods) ui8.say([reading ? 'Reading the lights, up to 30 seconds.' : /did not|not running|no answer|LIN/i.test(lightMsg) ? lightMsg : 'Press Read lights to list the lights in this car.', 'Reading changes nothing. A test lights one light for 10 seconds, then the car has it back. IterioDev Comfort has to be installed.']);
            else ui8.table(mods, (m) => {
                const x = ui8.mx + 30, y = ui8.ry + 12;
                ui8.cv.fillRect(x, y, 16, 16, '#' + m.rgb.map((v) => ('0' + v.toString(16)).slice(-2)).join('')); ui8.cv.strokeRoundRect(x, y, 16, 16, 0, 1, '#ffffff90');
                ui8.cell(m.name, 60, 330, TEXT); ui8.cell(seen[m.key] ? 'You saw: ' + seen[m.key] : m.bus.name + ', module ' + m.nad + ', ' + L.hex(m.loc), 340, 590, DIM);
                ui8.cell(m.faults.length ? m.faults.join(', ') : lit.has(m.key) ? 'Lit' : 'Brightness ' + m.bright, 600, 808, m.faults.length ? CRIT : DIM, true);
            }, { lit: (m) => lit.has(m.key), tap: (m) => (w || hold || lit.has(m.key) ? null : { key: 'lit' + m.key, run: () => put(m, 10) }) });
            ui8.head(['Lights']);
            ui8.list([
                { key: 'Read lights', label: 'Read lights', about: reading ? 'Reading, up to 30 seconds' : mods ? lightMsg : 'Lists every light and its colour', off: reading, run: readLights },
                { key: 'unlock', label: 'Allow light tests', about: unlocked() ? (w ? w : min(unlockedTill)) : 'For 5 minutes, only while the car stands', warn: unlocked() && !!w, box: true, on: unlocked(), run: () => { if (unlocked()) { unlockedTill = 0; giveBack('locked'); } else unlockedTill = Date.now() + UNLOCK_MS; } },
                { key: 'finder', label: 'Find a light', about: block || 'Lights them one by one, you say where', more: true, off: !!block || !!hold, run: () => { ui8.reset(); startFinder(); } },
                { key: 'hold', label: 'Hold seat lights', about: hold ? min(hold.till) : block || 'Keeps them on for 10 minutes', box: true, on: !!hold, off: !hold && !!block, run: toggleHold }]);
        }
        function drawUnits() {
            const n = Object.keys(ECU).length;
            ui8.title(units ? units.length + ' answered' : 'Control units', unitBusy ? unitMsg : '', unitBusy ? unitBusy / n : 0);
            if (!units) ui8.say(['Press Find units to list the control units in this car.', 'Each known address is asked one question. Nothing is changed.']);
            else ui8.table(units, (u) => { ui8.cell(L.hex(u.a), 30, 100, HEAD); ui8.cell(ECU[u.a], 110, 480, TEXT); ui8.cell(u.index ? 'Software index ' + u.index : u.why, 490, 808, DIM); });
            ui8.head(['Car', 'Control units'], up);
            ui8.list([{ key: 'Find units', label: 'Find units', about: unitBusy ? 'Asking ' + unitBusy + ' of ' + n : 'Takes about a minute', off: !!unitBusy, run: findUnits }, saveRow()]);
        }
        function drawInterfaces() {
            const total = cat ? Object.keys(cat.data).length : 0;
            if (open) {
                const names = Object.keys(open.m).sort((a, b) => (open.m[a] < open.m[b] ? -1 : open.m[a] > open.m[b] ? 1 : a < b ? -1 : 1));
                ui8.title(names.length + ' items', open.used ? 'Used by a known app' : 'Used by no known app');
                ui8.table(names, (n) => {
                    const d = open.m[n], w = d.indexOf('w', 2) > 0;
                    ui8.cell(n, 30, 460, TEXT); ui8.cell(d[0] === 'm' ? 'Method' : d[0] === 'b' ? 'Event' : 'Signal', 470, 560, DIM);
                    ui8.cell(d[0] === 'f' ? [d.indexOf('r', 2) > 0 && 'read', d.indexOf('s', 2) > 0 && 'notify', w && 'can be set'].filter(Boolean).join(', ') : '', 570, 808, w ? WARN : DIM);
                });
                ui8.head(['Interfaces', short(open.id)], () => { open = null; ui8.reset(); });
                ui8.info('Full name', open.id, 40, 3);
                return;
            }
            ui8.title(total ? hits.length + ' of ' + total + ' interfaces' : 'Interfaces', !cat && catPart >= 0 ? 'Reading, ' + Math.round(catPart * 100) + ' %' : total ? hits.filter((h) => !h.used).length + ' used by no known app' : '', !cat ? catPart : 0);
            if (cat && !total) ui8.say(['This app may not read the list of interfaces.'].concat(cat.tried));
            ui8.table(hits, (h) => {
                ui8.dot(h.used ? OFF : GO); ui8.cell(short(h.id), 56, 400, TEXT); ui8.cell(Object.keys(h.m).length + ' items' + (h.settable ? ', ' + h.settable + ' can be set or called' : ''), 410, 700, DIM);
                ui8.cell(h.used ? 'Used' : 'Unused', 710, 808, h.used ? DIM : GO, true);
            }, { tap: (h) => ({ key: 'if' + h.id, run: () => { open = h; ui8.reset(); } }) });
            ui8.head(['Car', 'Interfaces'], up);
            ui8.list(CAT.TOPICS.map((x, i) => ({ key: 'topic' + i, label: x[0], box: true, on: i === topic, lit: i === topic, run: () => { topic = i; const y = ui8.side.y; find(); ui8.side.y = y; } })));
        }
        function drawInput() {
            const x = ui8.mx + PAD.x, cv = ui8.cv;
            ui8.title('Touch', finger ? Math.round(finger[0]) + ', ' + Math.round(finger[1]) : 'Drag in the box');
            cv.fillRect(x, PAD.y, PAD.w, PAD.h, FIELD); cv.strokeRoundRect(x + 0.5, PAD.y + 0.5, PAD.w - 1, PAD.h - 1, 0, 1, LINE);
            cv.clip(x, PAD.y, PAD.w, PAD.h);
            if (trail.length > 1) cv.polyline(trail, 4, HEAD);
            if (finger) { cv.fillRect(x, finger[1], PAD.w, 1, '#ffffff50'); cv.fillRect(finger[0], PAD.y, 1, PAD.h, '#ffffff50'); cv.circle(finger[0], finger[1], 11, TEXT); }
            cv.noclip();
            ui8.head(['Car', 'Input'], up);
            if (ui8.full) return;
            if (!events.length) ui8.wrap('Drag in the box, then turn, press and tilt the controller. What arrives is listed here.', ui8.px + 30, 68, 17, TEXT, 400, 24);
            events.slice(0, 8).forEach((e, i) => { ui8.fit(e.s, ui8.px + 30, 66 + i * 40, 16, i ? DIM : TEXT, 400); cv.fillRect(ui8.px + 15, 79 + i * 40, 430, 1, LINE); });
        }
        function drawHead() {
            const l = places.map((p) => [p.name, p.state]).concat([['Tailscale proxy', tail ? tail.verdict : 'Run Collect everything first']], usb === null ? [['USB', 'This app may not look']] : usb.length ? usb.map((u) => ['USB: ' + u.name, u.kind.replace('Xbox-type controller', 'Xbox pad') + ', ' + u.open]) : [['USB', 'Nothing plugged in']]);
            ui8.title('What apps may reach', l.filter((x) => /^read|, read|^SOCKS5/.test(x[1])).length + ' of ' + l.length);
            ui8.table(l, (x) => { const ok = /^read|, read|^SOCKS5/.test(x[1]); ui8.dot(ok ? GO : OFF); ui8.cell(x[0], 56, 420, TEXT); ui8.cell(cap(x[1]), 430, 808, ok ? TEXT : DIM); });
            ui8.head(['Car', 'Access'], up);
            ui8.list([saveRow()]);
        }
        function drawModem() {
            const c = net || lookNet(), y = LOOK.TOP + 4 * LOOK.ROW;
            ui8.title(c.good + ' of 4 checks', '', c.good / 4);
            ui8.table(c.steps, (s) => { ui8.dot(s.ok === true ? GO : s.ok === false ? CRIT : OFF); ui8.cell(s.q, 56, 340, TEXT); ui8.cell(s.a, 350, 808, s.ok ? TEXT : DIM); }, { still: true });
            ui8.t('What changed', ui8.mx + 30, y + 29, 18, HEAD); ui8.cv.fillRect(ui8.mx + 15, y + 41, ui8.cw - 30, 1, LOOK.HLINE);
            ui8.table(netLog.slice().reverse(), (e, i) => { ui8.cell(ago(Date.now() - e.at), 30, 120, DIM); ui8.cell(e.s, 130, 808, i ? DIM : TEXT); }, { from: y + 42 });
            ui8.head(['Car', '4G stick'], up);
            ui8.list([saveRow()], '', ui8.info('Result', c.verdict, 40, 5));
        }
        function drawCar() {
            if (Date.now() - sysAt > 5000) probe();
            const d = { units: drawUnits, ifaces: drawInterfaces, input: drawInput, head: drawHead, modem: drawModem }[sub];
            if (d) { d(); return; }
            const s = sys || {}, used = s.memTotal && s.memFree !== null ? 1 - s.memFree / s.memTotal : 0;
            ui8.title('Head unit', s.temp === null || s.temp === undefined ? '' : s.temp + ' °C at its hottest');
            ui8.table([['Memory', s.memFree === null ? '--' : s.memFree + ' of ' + s.memTotal + ' MB free', used > 0.9 ? CRIT : TEXT], ['Load', (s.load || []).join('  ') + '  on ' + s.cpus + ' cores'], ['This app', s.own + ' MB, user ' + s.uid], ['Frames', (fps() === null ? '--' : fps() + ' a second') + (ui8.cv.own ? ', drawn by the GPU' : ', drawn in software')],
                ['Speed', speed === null ? 'Unknown' : speed.toFixed(1) + ' km/h' + (Date.now() - speedAt < 1000 ? '' : ', ' + ago(Date.now() - speedAt) + ' old')], ['Node', s.node + ', ' + s.arch], ['Kernel', s.kernel]], (x) => { ui8.cell(x[0], 30, 200, DIM); ui8.cell(x[1], 210, 808, x[2] || TEXT); });
            ui8.head(['Car']);
            const go = (k, label, about) => ({ key: k, label, about, more: true, run: into(k) });
            ui8.list([go('units', 'Control units', units ? units.length + ' answered' : 'Which ones answer'), go('ifaces', 'Interfaces', 'What the car offers to apps'), go('head', 'Access', 'What apps may reach, and USB'), go('modem', '4G stick', net ? net.good + ' of 4 checks' : 'Would one give this car internet'), go('input', 'Input', 'Test the touchscreen and controller')]);
        }
        function drawOptions() {
            const rp = ctx.reports && ctx.reports.url ? ctx.reports : null; if (rp && sub === 'pair') { share.draw(ui8, () => { share.clear(); up(); }); return; }
            const a = rows.filter((r) => r.at).length;
            ui8.title('What the report holds', saved());
            ui8.table([['Signals', a + ' of ' + rows.length + ' answer'], ['Guided test', guided.length ? guided.length + ' of ' + STEPS.length + ' steps' : 'Not done yet'], ['Wheel and pedals', wheel.done('off') + wheel.done('on') ? wheel.done('off') + wheel.done('on') + ' of ' + (WT.SETS.off.length + WT.SETS.on.length) + ' steps' : 'Not done yet'], ['Recording', lastRec ? lastRec.changes + ' changes' : rec ? 'Recording now' : 'None yet'], ['Lights', mods ? mods.length + ' found, ' + Object.keys(seen).length + ' looked for' : 'Not read yet'], ['Control units', units ? units.length + ' answered' : 'Not asked yet'],
                ['Interfaces', cat ? Object.keys(cat.data).length + ' found' : 'Not read yet'], ['Left out', 'VIN, position, calls, accounts and what plays']], (x) => { ui8.cell(x[0], 30, 200, DIM); ui8.cell(x[1], 210, 808, TEXT); });
            ui8.head(['Options']);
            ui8.list([saveRow(), rp && { key: 'reports', label: 'Share reports', about: 'Sends errors and usage, never who you are', box: true, on: rp.on, run: () => rp.set(!rp.on) }, share.row(),
                { key: 'side', label: 'Configuration', about: ui8.lhd ? 'Left-hand drive' : 'Right-hand drive', note: 'Change', run: () => { ui8.lhd = !ui8.lhd; try { fs.writeFileSync(OPTS, JSON.stringify({ lhd: ui8.lhd })); } catch (e) { say('Not saved: ' + (e.code || e.message)); } } },
                rp && { key: 'pair-page', label: 'Pair this car', about: rp.paired ? 'Paired, it can send its report' : 'Only for the maker\'s own car', more: true, run: into('pair') }].filter(Boolean));
        }
        const DRAW = { collect: drawCollect, signals: drawSignals, lights: drawLights, car: drawCar, options: drawOptions };

        async function render() {
            const cv = ctx.canvas(LOOK.W, LOOK.H).clear('#000000');
            ui8.begin(cv, page);
            frames.push(Date.now()); if (frames.length > 60) frames.shift();
            DRAW[page]();
            if (note && Date.now() - noteAt < 4000) ui8.toast(note);
            ui8.end();
            await ui.image('MAIN_GFX', cv);
        }
        if (ctx.onScroll) ctx.onScroll((dy) => ui8.scroll(dy));
        ui.onVisible((name, v) => { if (name === 'MAIN') { visible = v; if (v) startSignals(); } });
        try { const f = hmiicons.font(ICONS); iconsFound = f ? Object.keys(f.at).length : 0; log.info('icons from the car: ' + iconsFound + ' of ' + ICONS.length); } catch (e) { log.warn('icons: ' + e); }
        // a widget on the home screen starts the app in the background: nothing asks the car anything before the app is open
        ctx.loop('MAIN', 5, () => { visible = true; startSignals(); return render(); });
        render().then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + (e && e.stack || e)));
    },
});

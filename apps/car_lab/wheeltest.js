'use strict';
/**
 * wheeltest.js - could the steering wheel, the brake, the paddles and the wheel's buttons steer a game while the car is
 * parked? Which of them arrive, how often, how small a movement shows, and whether a button's release arrives too (so
 * that holding it can be told from pressing it). It only listens. main.js draws it and says when it may run.
 */
const SA = 'de.bmw.chassis.SteeringAngle', X = 'de.bmw.infotainment.drivingexcitement.XView', B = 'de.bmw.infotainment.controlelements.SteeringWheelPushButton';
const DSC = 'de.bmw.chassis.VehicleStabilizationManagement', PEDAL = 'de.bmw.powertrain.AcceleratorPedal', FES = 'de.bmw.infotainment.drivingexcitement.FES';
const WATCH = [[SA], [X], [B], [DSC], [PEDAL], [FES, 'operationPaddleSwitch'], ['de.bmw.infotainment.vehicle.CDS', 'statusEngineSpeed2']];
const SKIP = /^(crc|alive)/i, MAX_TRACE = 30000, READY_MS = 3000, DEG = 0.04395;    // degrees in one step of the car's own steering angle
// s: seconds; ask: a question once the step is over
const REACT = 'Did the car also do what the button normally does?';
// engine off: the wheel is locked or heavy, so only what it gives by itself; the accelerator only here
const OFF = [
    { k: 'offrest', t: 'Hands and feet off, touch nothing', s: 5 },
    { k: 'offtiny', t: 'Nudge the wheel a tiny bit left and right, slowly', s: 8 },
    { k: 'offfree', t: 'Turn left as far as it goes easily, then right. Do not force it', s: 10 },
    { k: 'offhold', t: 'Hold it gently to the left for 3 seconds, then let go', s: 8 },
    { k: 'offquick', t: 'Nudge it left and right, quickly', s: 6 },
    { k: 'offpedal', t: 'Press the accelerator slowly to half, then let go', s: 8 },
    { k: 'offbrake', t: 'Press and let go of the brake three times', s: 8 },
];
const ON = [
    { k: 'rest', t: 'Hands and feet off, touch nothing', s: 5 },
    { k: 'tiny', t: 'Turn the wheel a tiny bit left and right, slowly', s: 8 },
    { k: 'turn', t: 'Turn a quarter turn left, then right, then straight', s: 10 },
    { k: 'quick', t: 'Turn a little left and right, quickly', s: 7 },
    { k: 'brake', t: 'Press and let go of the brake three times', s: 8 },
    { k: 'brakehold', t: 'Press the brake slowly and hold it for 3 seconds', s: 8 },
    { k: 'paddle', t: 'Foot off the brake. Pull the left paddle, then the right', s: 8 },
    { k: 'paddlehold', t: 'Hold the left paddle for 2 seconds, then the right', s: 9 },
    { k: 'volume', t: 'Press volume up on the wheel, then volume down', s: 7, ask: REACT },
    { k: 'volumehold', t: 'Hold volume down on the wheel for 2 seconds', s: 6, ask: REACT },
    { k: 'skip', t: 'Press skip forward on the wheel, then skip back', s: 7, ask: REACT },
    { k: 'skiphold', t: 'Hold skip forward on the wheel for 2 seconds', s: 6, ask: REACT },
    { k: 'roller', t: 'Turn the roller on the wheel up, then down', s: 7, ask: REACT },
    { k: 'rollerhold', t: 'Hold the roller pressed in for 2 seconds', s: 6, ask: REACT },
];
const SETS = { off: OFF, on: ON };
/** the car's raw 16 bit angle, signed; null when it is not one */
function angle(raw) { const n = Number(raw); if (raw === undefined || raw === '' || !isFinite(n) || n % 1 || n < 0 || n > 65535 || n === 32767 || n === 32768) return null; return (n > 32767 ? n - 65536 : n) * DEG; }
const round = (n, d) => Math.round(n * Math.pow(10, d)) / Math.pow(10, d);

function create(rows) {
    const mine = rows.filter((r) => WATCH.some((w) => w[0] === r.i && (!w[1] || w[1] === r.f))), times = new Map();
    const name = (r) => r.i.split('.').pop() + '.' + r.f, find = (i, f) => mine.find((r) => r.i === i && r.f === f);
    let run = null, results = [], began = 0, full = false, size = 0;
    const traces = { off: [], on: [] };
    /** each message of a signal, changed or not */
    function message(r, all, ch) {
        const x = mine.indexOf(r); if (x < 0) return;
        const now = Date.now(); let l = times.get(r); if (!l) times.set(r, l = []);
        l.push(now); if (l.length > 400) l.shift();
        if (!run || run.phase !== 'go') return;
        const k = ch.filter((f) => !SKIP.test(f)), c = run.got[x] || (run.got[x] = { r, times: [], members: {} });
        c.times.push(now);
        k.forEach((f) => { const m = c.members[f] || (c.members[f] = { first: r.all ? r.all[f] : undefined, l: [] }); m.l.push([now, all[f]]); });
        if (size < MAX_TRACE) { size++; const o = [now - began, x]; if (k.length) { const v = {}; k.forEach((f) => { v[f] = all[f]; }); o.push(v); } traces[run.set].push(o); } else full = true;
    }
    /** messages a second over the last two seconds */
    function rate(r) { const l = times.get(r) || [], now = Date.now(), n = l.filter((t) => now - t < 2000).length; return Math.round(n / 2); }
    const median = (l) => (l.length ? l.slice().sort((a, b) => a - b)[l.length >> 1] : null);
    /** what one member of a signal did in a step: numbers get a range and their smallest change, the rest their presses */
    function member(m, end, f) {
        // an angle passes from 65535 to 0 at straight ahead: signed, or that would look like a jump
        const signed = /steeringangle/i.test(f) && !/qualifier/i.test(f) ? (s) => { const n = Number(s); return n > 32767 ? n - 65536 : n; } : Number;
        const v = m.l.map((x) => x[1]), known = m.first !== undefined, o = { changes: v.length }, all = known ? [m.first].concat(v) : v;
        if (all.length && all.every((s) => /^-?\d+(\.\d+)?$/.test(s))) {
            const n = all.map(signed), d = n.slice(1).map((y, i) => Math.abs(y - n[i])).filter((y) => y > 0);
            o.min = Math.min.apply(null, n); o.max = Math.max.apply(null, n); if (d.length) o.smallest = Math.min.apply(null, d);
            if (signed !== Number) { o.low = o.min - n[0]; o.high = o.max - n[0]; o.far = o.max - o.min; }
        }
        o.values = Array.from(new Set(all)).slice(0, 12);
        // at rest: as before the step, or as at its end when that was not known
        const rest = known ? m.first : v[v.length - 1]; let from = null, n = 0, longest = 0;
        m.l.forEach((x) => { if (x[1] !== rest && from === null) { from = x[0]; n++; } else if (x[1] === rest && from !== null) { longest = Math.max(longest, x[0] - from); from = null; } });
        o.rest = rest; o.presses = n; o.released = from === null; o.longestMs = from === null ? longest : Math.max(longest, end - from);
        return o;
    }
    function finish() {
        const s = run.steps[run.i], end = Date.now(), got = Object.keys(run.got).map((x) => {
            const c = run.got[x], gaps = c.times.slice(1).map((t, i) => t - c.times[i]), members = {};
            Object.keys(c.members).forEach((f) => { members[f] = member(c.members[f], end, f); });
            return { signal: name(c.r), messages: c.times.length, medianGapMs: median(gaps), longestGapMs: gaps.length ? Math.max.apply(null, gaps) : null, members };
        });
        results = results.filter((q) => q.k !== s.k);
        results.push({ k: s.k, step: s.t, seconds: round((end - run.at) / 1000, 1), got });
        run.phase = s.ask ? 'ask' : 'done';
        if (!s.ask) next();
    }
    function begin(set, i) { run = i >= SETS[set].length ? null : { set, steps: SETS[set], i, phase: 'ready', at: Date.now(), got: {} }; }
    function next() { begin(run.set, run.i + 1); }
    function clock() {
        if (!run) return;
        const t = Date.now();
        if (run.phase === 'ready' && t - run.at >= READY_MS) { run.phase = 'go'; run.at = t; } else if (run.phase === 'go' && t - run.at >= run.steps[run.i].s * 1000) finish();
    }
    const api = {
        message, rate, clock,
        /** set: 'off' or 'on', the engine; the other one's results stay */
        start(set) { results = results.filter((q) => !SETS[set].some((x) => x.k === q.k)); traces[set] = []; size = traces.off.length + traces.on.length; full = false; began = Date.now(); begin(set, 0); },
        stop() { run = null; },
        skip() { if (run) next(); },
        again() { if (run) begin(run.set, run.i); },
        answer(a) { const k = run.steps[run.i].k, q = results.find((x) => x.k === k); if (q) q.carReacted = a; next(); },
        get run() { return run; }, done(set) { return results.filter((q) => SETS[set].some((x) => x.k === q.k)).length; },
        /** seconds left in this part, and how much of it is over */
        left() { const all = run.phase === 'ready' ? READY_MS : run.steps[run.i].s * 1000, t = Math.min(all, Date.now() - run.at); return { s: Math.ceil((all - t) / 1000), f: t / all }; },
        /** the steering angle now, in degrees, from the first signal that gives one */
        degrees() {
            for (const c of [[SA, 'ActualSteeringAngleDriver'], [SA, 'actualSteeringAngleDriverNoCRC'], [X, 'statusSteeringAngleDriver']]) {
                const r = find(c[0], c[1]), k = r && r.all && Object.keys(r.all).find((f) => /steeringangle/i.test(f) && !/qualifier/i.test(f) && angle(r.all[f]) !== null);
                if (k) return { deg: angle(r.all[k]), r };
            }
            return null;
        },
        value(i, f, m) { const r = find(i, f); return r && r.all ? { r, v: m ? r.all[m] : Object.keys(r.all).filter((k) => !SKIP.test(k)).map((k) => r.all[k]).join(', ') } : null; },
        verdict(set) { return verdict(results, set); },
        report() { return results.length ? { steps: results, verdict: { off: verdict(results, 'off'), on: verdict(results, 'on') }, degreesPerStep: DEG, fields: mine.map(name), traceOff: traces.off, traceOn: traces.on, traceFull: full } : null; },
    };
    return api;
}
/** the answers in words: [[what, answer, good]]; good null = that step was not done */
function verdict(results, set) {
    const by = (k) => results.find((q) => q.k === k), out = [];
    const pick = (q, sig, mem) => { let best = null; if (q) q.got.forEach((g) => { if (sig.test(g.signal)) Object.keys(g.members).forEach((f) => { const m = g.members[f]; if (mem.test(f) && m.changes && (!best || m.changes > best.m.changes)) best = { g, f, m }; }); }); return best; };
    const add = (what, q, found, words) => out.push([what, !q ? 'Not done yet' : found ? words(found) : 'Nothing arrived', !q ? null : !!found]);
    const deg = (n, d) => round(n * DEG, d || 1) + '°';
    const steer = (q) => {
        if (!q) return null;
        let best = null;
        q.got.forEach((g) => { if (/SteeringAngleDriver/i.test(g.signal)) Object.keys(g.members).forEach((f) => { const m = g.members[f]; if (/steeringangle/i.test(f) && !/qualifier/i.test(f) && m.smallest && (!best || m.changes > best.m.changes)) best = { g, m }; }); });
        return best;
    };
    // signed values: how far it went, and where it stood at the end
    const press = (b) => (b.m.released ? 'Press and release arrive' : 'Press arrives, no release') + ', ' + b.m.presses + (b.m.presses === 1 ? ' time' : ' times');
    const brake = [/StabilizationManagement/i, /brak/i];
    if (set === 'off') {
        const q = by('offfree'), f = steer(q), t = steer(by('offtiny')), qk = steer(by('offquick'));
        add('Wheel moves easily', q, f, (b) => deg(b.m.far) + ' in all, ' + deg(Math.max(0, -b.m.low)) + ' one way, ' + deg(Math.max(0, b.m.high)) + ' the other');
        add('Smallest movement', by('offtiny'), t, (b) => deg(b.m.smallest, 2));
        add('Updates while moving', by('offquick'), qk, (b) => Math.round(b.g.messages / by('offquick').seconds) + ' a second');
        add('Accelerator', by('offpedal'), pick(by('offpedal'), /AcceleratorPedal/, /angle/i), (b) => 'Works, up to ' + Math.round(b.m.max * 0.025) + ' %');
        add('Brake', by('offbrake'), pick(by('offbrake'), brake[0], brake[1]), press);
        return out;
    }
    const turn = by('turn') || by('quick'), s = steer(turn), tiny = steer(by('tiny'));
    add('Steering wheel', turn, s, (b) => Math.round(b.g.messages / turn.seconds) + ' updates a second');
    add('Smallest movement', by('tiny'), tiny, (b) => deg(b.m.smallest, 2));
    const held = (b) => (!b.m.released ? 'Press arrives, no release' : (b.m.longestMs > 1200 ? 'Holding works, ' : 'Too short to hold, ') + round(b.m.longestMs / 1000, 1) + ' s');
    add('Brake', by('brake'), pick(by('brake'), brake[0], brake[1]), press);
    add('Brake held', by('brakehold'), pick(by('brakehold'), brake[0], brake[1]), held);
    add('Paddles', by('paddle'), pick(by('paddle'), /PaddleSwitch/, /./), press);
    add('Paddles held', by('paddlehold'), pick(by('paddlehold'), /PaddleSwitch/, /./), held);
    [['volume', 'Volume button'], ['skip', 'Skip button'], ['roller', 'Roller']].forEach((b) => {
        const q = by(b[0]), h = by(b[0] + 'hold'), re = /SteeringWheelPushButton/, tell = (x) => (x && x.carReacted ? '. Car reacts: ' + x.carReacted.toLowerCase() : '');
        add(b[1], q, pick(q, re, /./), (f) => (b[0] === 'roller' ? f.m.changes + ' changes' : press(f)) + tell(q));
        add(b[1] + ' held', h, pick(h, re, /./), (f) => held(f) + tell(h));
    });
    return out;
}
module.exports = { create, verdict, angle, SETS, DSC, PEDAL, FES, B };

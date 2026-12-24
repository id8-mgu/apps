'use strict';
/**
 * share.js - the maker's own car: paired once with a code typed here, it can send its whole report. A car that is not
 * paired has nothing to send with, and with Share reports off nothing is sent. The code is never logged or kept.
 */
const { TEXT, DIM, LINE, HLINE, FIELD, OFF } = require('./look');
const SETS = { abc: ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'], ABC: ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'], '#+=': ['1234567890', '-_.,:;!?@#', '$%&*+=/()', "'\"<>[]{}~"] };
const NEXT = { abc: 'ABC', ABC: '#+=', '#+=': 'abc' }, LEAST = 8, MOST = 64;
/** why it did not work, for the screen */
const why = (e) => { const m = String(e && e.message || e); return /no internet/.test(m) ? 'No internet. Allow it for Car Lab in the MGU Store' : /answer 403/.test(m) ? 'Wrong code' : /answer 429/.test(m) ? 'Too many tries, try again tomorrow' : /answer 401/.test(m) ? 'This car has to be paired again' : /answer \d+/.test(m) ? 'The service said no (' + /answer \d+/.exec(m)[0].slice(7) + ')' : 'No connection to the service'; };

/** what happens to a report that waits */
const waits = (e) => (/answer 401/.test(e.message) ? 'Not sent. This car has to be paired again' : /no internet/.test(e.message) ? 'Report kept, goes when there is internet' : 'Report kept, it tries again by itself');

/** rp: the kit's Reports; make(): { title, summary, report }; say(text): a short message on the screen */
function create(rp, make, say) {
    let code = '', set = 'abc', busy = false, sending = false, told = '', last = '';
    const ready = () => !!(rp && rp.url && rp.paired);
    async function send(what) {
        if (!ready() || !rp.on || sending) return false;
        sending = true;
        try { const m = make(what), n = await rp.send(m.title, m.summary, m.report); last = 'Sent, number ' + n; say('Report sent'); return true; } catch (e) { last = e.kept ? '' : 'Not sent. ' + why(e); say(e.kept ? waits(e) : last); return false; } finally { sending = false; }
    }
    async function pair() {
        if (busy || code.length < LEAST) return;
        const c = code; code = ''; busy = true; told = '';
        try { await rp.pair(c); say('This car is paired'); } catch (e) { told = why(e); } finally { busy = false; }
    }
    const type = (ch) => () => { if (!busy && code.length < MOST) { code += ch; told = ''; } };
    return {
        send, ready,
        /** the row that sends, only on a paired car */
        row: () => ready() && { key: 'send', label: 'Send report', about: sending ? 'Sending' : !rp.on ? 'Turn on Share reports first' : rp.waiting ? (rp.waiting === 1 ? '1 report waits' : rp.waiting + ' reports wait') + ' for internet' : last || 'Sends the whole report to the maker', off: sending || !rp.on, run: () => send('Sent by hand') },
        clear() { code = ''; told = ''; set = 'abc'; },
        /** the page: the keys in the main view, the actions in the panel */
        draw(ui, back) {
            const cv = ui.cv, x = ui.mx + 30, w = ui.cw - 60, kw = w / 10, kh = 58, top = 114;
            if (rp.paired) {
                ui.title('This car is paired'); ui.say(['This car sends its whole report after Collect everything, the guided test, the wheel test and the sound test.', 'It leaves out the VIN, position, calls, accounts and what plays. With Share reports off, nothing is sent.', 'Without internet, the newest five reports wait here and go at the next connection. Unpairing, or turning Share reports off, deletes them.']);
                ui.head(['Options', 'Pair this car'], back);
                ui.list([{ key: 'unpair', label: 'Unpair', about: 'This car can no longer send its report', run: () => { rp.unpair(); last = ''; say('This car is not paired any more'); } }]);
                return;
            }
            ui.title('Type the pairing code', busy ? 'Checking' : told);
            cv.fillRect(x, 54, w, 44, FIELD); cv.strokeRoundRect(x + 0.5, 54.5, w - 1, 43, 0, 1, HLINE);
            // only the character typed last can be read
            ui.fit(code ? '*'.repeat(code.length - 1) + code.slice(-1) : 'At least ' + LEAST + ' characters', x + 15, 83, 20, code ? TEXT : DIM, w - 30);
            SETS[set].forEach((r, j) => r.split('').forEach((ch, i) => {
                const kx = x + (10 - r.length) * kw / 2 + i * kw, ky = top + j * (kh + 5);
                cv.fillRect(kx + 2, ky, kw - 4, kh, FIELD); cv.strokeRoundRect(kx + 2.5, ky + 0.5, kw - 5, kh - 1, 0, 1, LINE);
                ui.t(ch, kx + kw / 2, ky + 37, 22, busy ? OFF : TEXT, { align: 'center' });
                ui.tap(kx, ky, kw, kh, 'kb-' + j + '-' + i, type(ch));
            }));
            ui.head(['Options', 'Pair this car'], back);
            ui.list([{ key: 'pair', label: 'Pair', about: busy ? 'Checking the code' : code.length < LEAST ? 'Type the whole code first' : 'Checks the code', off: busy || code.length < LEAST, run: pair },
                { key: 'kb-set', label: 'Other keys', about: 'Capitals, then signs', note: NEXT[set], run: () => { set = NEXT[set]; } },
                { key: 'kb-back', label: 'Delete', about: 'Removes the last character', off: busy || !code, run: () => { code = code.slice(0, -1); } },
                { key: 'kb-clear', label: 'Clear', about: 'Removes them all', off: busy || !code, run: () => { code = ''; } }], 'Only for the maker\'s own car.');
        },
    };
}
module.exports = { create, why, SETS };

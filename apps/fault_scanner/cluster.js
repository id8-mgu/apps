'use strict';
/** cluster.js - what the instrument cluster tells the head unit: Check Control messages and service items. Only listens. */
const IFACE = 'de.bmw.infotainment.KombiInterface_2';
const COLOURS = ['DEFAULT', 'RED', 'YELLOW', 'GREEN', 'ORANGE'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const clean = (s) => String(s === undefined || s === null ? '' : s).replace(/[\x00-\x1f\x7f]+/g, ' ').trim();
const colour = (c) => (typeof c === 'number' ? COLOURS[c] : String(c || '')) || 'DEFAULT';
/** the object that has the key, however deep the car wraps it */
function having(v, key, deep) {
    if (!v || typeof v !== 'object' || deep > 4) return null;
    if (v[key] !== undefined) return v;
    for (const k of Object.keys(v)) { const r = having(v[k], key, (deep || 0) + 1); if (r) return r; }
    return null;
}
const items = (v, name) => (Array.isArray(v) ? v : v && (Array.isArray(v[name]) ? v[name] : Array.isArray(v.value) ? v.value : [])) || [];

function message(e) {
    const m = having(e, 'cCShortName') || having(e, 'cCName');
    return m && { id: m.cCIdentifer !== undefined ? m.cCIdentifer : m.cCIdentifier, name: clean(m.cCShortName || m.cCName).replace(/\.$/, ''), colour: colour(m.cCColor) };
}
function service(e) {
    const s = having(e, 'cBSIdentifier'); if (!s) return null;
    const way = clean(s.cBSServiceWay), d = /^(\d{4})-(\d\d)/.exec(clean(s.cBSServiceDate)), date = d && MONTHS[d[2] - 1] ? MONTHS[d[2] - 1] + ' ' + d[1] : '';
    const due = way && date ? way + ' or ' + date : way || date;
    return { name: clean(s.cBSServcieName || s.cBSServiceName), due: due ? due[0].toUpperCase() + due.slice(1) : 'No date given', colour: colour(s.cBSColor), left: typeof s.cBSAvail === 'number' && s.cBSAvail >= 0 && s.cBSAvail <= 100 ? s.cBSAvail : null };
}
/** -> { messages, service }: null until the car has answered, then lists that keep themselves up to date */
function listen(signals, log) {
    const about = {}, out = { messages: null, service: null };
    const fill = () => { if (out.messages) out.messages.forEach((m) => { m.about = about[m.id] || ''; }); };
    signals.watch(IFACE, '1', {
        ccList: (v) => { out.messages = items(v, 'ccList').map(message).filter((m) => m && m.name); fill(); },
        // the newest message comes with a longer text; its second line says what to do
        newCCMessage: (v) => { const m = having(v, 'additionalDescription'); if (!m) return; const t = String(m.additionalDescription).split('\n').slice(1).join(' '); about[m.cCIdentifier] = clean(t); fill(); },
        cbsDataServiceList: (v) => { out.service = items(v, 'cbsDataServiceList').map(service).filter((s) => s && s.name); },
    }, log).catch((e) => log.warn('instrument cluster: ' + (e && e.message || e)));
    return out;
}
module.exports = { listen, message, service };

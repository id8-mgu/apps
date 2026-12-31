'use strict';
/** Every control of the shared menu (kit/runtime/menu.js), as an example and for menu-test.js. Not for the car. */
const mgu = require('./kit/mgu'), { Menu } = require('./kit/menu');
const line = [[[4, 8], [24, 8]], [[4, 14], [24, 14]], [[4, 20], [24, 20]]];
const S = { right: false, tick: true, sw: true, off: false, pick: 'b', vol: 40, bal: 0, hue: 0.4, ran: 0, hide: true, sq: 1, name: '', game: [], over: false, still: false };
const set = (k) => (v) => { S[k] = v; };
const hue = (f) => { const c = [0, 8, 4].map((n) => { const k = (n + f * 12) % 12; return Math.round(255 * (0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }); return '#' + c.map((v) => ('0' + v.toString(16)).slice(-2)).join(''); };
const pages = {
    rows: () => ({ main: (l) => { l.t('A main view', l.x0, 44, 18, '#22a2f2'); l.number('123', l.x0, 134, 96, '#ffffff', 'km/h', 22); l.meter(l.x0, 166, l.w0, 8, 0.6, '#22a2f2'); }, rows: [
        { key: 'plain', label: 'Pressed', value: S.ran, run: () => { S.ran++; } }, { key: 'tick', label: 'Tick box', box: true, on: S.tick, run: () => { S.tick = !S.tick; } }, { key: 'sw', label: 'Switch', toggle: true, on: S.sw, run: () => { S.sw = !S.sw; } },
        { head: 'More' }, { key: 'sub', label: 'A page inside', to: 'inside' }, { key: 'dead', label: 'Not available', off: true, run: () => { S.ran = -1; } }, { key: 'deadsw', label: 'Not available', toggle: true, on: false, off: true, run: () => { S.ran = -1; } },
        { key: 'read', label: 'Only to read', value: '42 °C', warn: true }, { key: 'ask', label: 'Ask first', run: () => menu.ask({ title: 'Delete it?', text: 'It cannot be brought back. This sentence is long so that it needs a second line in the question.', yes: 'Delete', run: () => { S.ran = 99; menu.say('Deleted'); } }) }] }),
    sliders: () => ({ rows: [{ key: 'vol', label: 'Volume', value: S.vol + ' %', about: 'From nothing to full', v: S.vol, hi: 100, step: 5, set: set('vol') }, { key: 'bal', label: 'Balance', value: S.bal, about: 'From the middle to either side', v: S.bal, lo: -10, hi: 10, mid: true, set: set('bal') },
        { key: 'hue', label: 'Colour', about: 'A strip of colours', v: S.hue, hi: 1, step: 0.02, colours: hue, set: set('hue') }, { key: 'pick', label: 'Drop-down', about: 'Opens inside the list', choices: ['a', 'b', 'c'].map((k) => ({ key: 'pick-' + k, label: 'Choice ' + k, on: S.pick === k, run: () => set('pick')(k) })) }, menu.sideRow()] }),
    more: () => ({ press: () => { S.ran += 10; }, main: (l) => { l.t('A table', l.x0, 40, 24, '#ffffff'); l.table({ n: 40, h: 44, top: 60, lit: (i) => i === S.pickRow, draw: (i, y) => { l.t('Line ' + (i + 1), l.x0 + 14, y + 30, 22, '#ffffff'); return { key: 'line-' + i, run: () => { S.pickRow = i; } }; } }); }, rows: [
        { key: 'two', label: 'Two lines', sub: 'Answered, 12 min ago', mark: 'New', run: () => { S.ran++; } }, { key: 'dot', label: 'A row with a name that is far too long for it', sub: 'Needs a look', subWarn: true, mark: true, run: () => { S.ran++; } },
        { key: 'squares', label: 'Colour', swatches: ['#ff2a1f', '#ff8a00', '#ffe14a', '#39d353', '#2ec4ff', '#2a5bff', '#b44cff', '#ffffff'].map((c, i) => ({ key: 'sq-' + i, colour: c, on: S.sq === i, run: () => { S.sq = i; } })) },
        { key: 'name', label: 'Name', value: S.name || 'None', run: () => menu.type({ title: 'Name this look', hint: 'My look 3', max: 18, run: (v) => { S.name = v || 'My look 3'; } }) }, { key: 'play', label: 'Play', to: 'play' }, { key: 'big', label: 'Play on the whole screen', to: 'big' }] }),
    far: () => ({ rows: Array.from({ length: 30 }, (x, i) => ({ key: 'far-' + i, label: 'Row ' + i, lit: i === 25, run: () => {} })) }),
    play: () => ({ top: 'more', own: game(false) }), big: () => ({ top: 'more', own: game(true) }),
    inside: () => ({ title: 'A page inside', back: 'rows', top: 'rows', rows: [{ key: 'one', label: 'One row', run: () => { S.ran++; } }] }),
};
const game = (all) => ({ all, draw: (l) => { l.t(all ? 'The whole screen' : 'A game', l.x0, 60, 40, '#ffffff'); }, turn: (d) => S.game.push(d), press: () => S.game.push('*'), push: (w) => { S.game.push(w); return w === 'up' || w === 'down'; },
    touch: (p, x) => { S.game.push('t' + p); if (all && p === 3) menu.open('more'); return true; }, leave: (k) => S.game.push('to ' + k), still: () => S.still });
const menu = new Menu({ items: [{ key: 'rows', name: 'Rows', icon: line, oem: ['BackArrow'] }, { key: 'sliders', name: 'Sliders', icon: line }, { key: 'more', name: 'More', icon: line }], page: (k) => pages[k](), side: { get: () => S.right, set: set('right') } });
mgu.run({ async start(ctx) { menu.run(ctx); } });
module.exports = { menu, S };

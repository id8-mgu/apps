'use strict';
/**
 * cars.js - the interiors: which lights each has, what they are called there, and where they are in its picture (1920 x 926,
 * right-hand drive). glow: a light's own picture, hit: where a finger finds it. models: the car's own code for itself.
 * sided: a light with a name on it, which has a picture of its own for left-hand drive.
 */
const M2 = { pHandle: [0, 302, 200, 168], pPanel: [0, 416, 74, 132], pFoot: [328, 468, 474, 284], pDash: [156, 226, 668, 248], tray: [812, 494, 262, 108], dDash: [1432, 260, 352, 250], dFoot: [1086, 498, 620, 292], dHandle: [1736, 332, 184, 184], dPanel: [1846, 464, 74, 132] };
const CARS = [
    { id: 'm2', models: ['G87'], name: 'M2', pic: 'm2', glow: M2, groups: { dash: 'Dash', centre: 'Phone tray', doors: 'Door handles', feet: 'Footwells', panel: 'Door panels' }, names: {},
        hit: { pHandle: [0, 286, 225, 138], pPanel: [0, 424, 160, 119], pFoot: [412, 524, 349, 218], pDash: [257, 286, 470, 102], centre: [807, 487, 272, 114], dDash: [1581, 286, 138, 102], dFoot: [1147, 545, 366, 206], dHandle: [1699, 318, 221, 145], dPanel: [1760, 465, 160, 124] } },
    { id: 'g42', models: ['G42'], name: '2 Series Coupe', pic: 'm2', like: 'm2' },
    { id: 'm3', models: ['G80', 'G81', 'G82', 'G83'], name: 'M3 and M4', pic: 'm3', groups: { dash: 'Dash', centre: 'Phone tray', doors: 'Door lines', feet: 'Footwells' }, names: { pHandle: 'Passenger door line', dHandle: 'Driver door line' },
        glow: {dDash: [1709, 355, 197, 146], pDash: [65, 312, 527, 187], dHandle: [1801, 543, 119, 282], pHandle: [0, 436, 166, 197], tray: [658, 570, 351, 172], dFoot: [1032, 550, 748, 376], pFoot: [241, 543, 406, 318]},
        hit: {dDash: [1702, 350, 189, 110], pDash: [91, 334, 475, 114], dHandle: [1770, 540, 150, 258], pHandle: [0, 437, 162, 152], centre: [708, 596, 256, 120], dFoot: [1199, 644, 471, 237], pFoot: [301, 576, 307, 231]} },
    { id: 'g20', models: ['G20', 'G21', 'G22', 'G23', 'G26', 'G28'], name: '3 Series, 4 Series and i4', pic: 'g20', groups: { dash: 'Dash', centre: 'Phone tray', doors: 'Door lines', feet: 'Footwells' }, names: { pHandle: 'Passenger door line', dHandle: 'Driver door line' },
        glow: {dDash: [1560, 200, 180, 141], pDash: [0, 187, 632, 191], dHandle: [1647, 344, 163, 273], pHandle: [0, 314, 103, 134], dFoot: [977, 409, 717, 321], pFoot: [145, 367, 507, 316]},
        hit: {dDash: [1552, 190, 162, 110], pDash: [11, 210, 595, 110], dHandle: [1634, 346, 150, 230], pHandle: [0, 302, 150, 110], dFoot: [1177, 474, 442, 189], pFoot: [226, 412, 364, 197]} },
    { id: 'x5', models: ['G05', 'G06', 'G18', 'F95', 'F96'], name: 'X5 and X6', pic: 'x5', groups: { dash: 'Light bar', centre: 'Centre console', doors: 'Door lines', feet: 'Footwells' }, names: { pHandle: 'Passenger door line', dHandle: 'Driver door line', pDash: 'Light bar', tray: 'Centre console' }, without: ['dDash'], sided: 'pDash',
        glow: {tray: [700, 362, 486, 284], dHandle: [1675, 296, 245, 335], pHandle: [0, 287, 227, 300], pDash: [310, 156, 436, 132], dFoot: [1088, 391, 555, 217], pFoot: [272, 395, 513, 223]},
        hit: {centre: [755, 370, 372, 218], dHandle: [1714, 306, 206, 248], pHandle: [0, 297, 188, 223], pDash: [324, 168, 407, 110], dFoot: [1210, 439, 345, 135], pFoot: [367, 435, 358, 157]} },
    { id: 'other', name: 'Another car', groups: { dash: 'Dash', centre: 'Phone tray', doors: 'Doors', feet: 'Footwells', panel: 'Door panels' }, names: { pHandle: 'Passenger door', dHandle: 'Driver door' } },
];
CARS.forEach((c) => { const l = c.like && CARS.find((q) => q.id === c.like); if (l) ['glow', 'groups', 'names', 'hit'].forEach((k) => { c[k] = l[k]; }); });
/** the interior for the model code the car gives: '' = the car has not said */
const ofModel = (code) => (code ? (CARS.find((c) => (c.models || []).indexOf(code) >= 0) || { id: 'other' }).id : '');
module.exports = { CARS, car: (id) => CARS.find((c) => c.id === id) || CARS[0], ofModel };

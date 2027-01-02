'use strict';
/**
 * codes.js - what a fault code means, in our own words. BMW's own texts are BMW's, so they are not in this app: a code
 * without an entry says what its control unit looks after and whether the fault is there now.
 *   explain(unit address, code, type) -> { text, means, todo, known }
 * type: which control unit it is exactly, as it says itself (scan.js, 6 hex digits) or undefined. The same code can mean
 * something else in another type, so a group (G) names the types it was checked for:
 *   one of them: known           a type of TYPES that is not among them: not used
 *   not said, or a new type:     used, and the page says that it is less certain
 */
const { ECU } = require('./kit/ecus');
const MORE = require('./codelist');
const hex = (n) => ('0' + n.toString(16).toUpperCase()).slice(-2);
/** the control unit's name in plain words; an address this app does not know is shown as it is */
const NAMES = { 0x01: 'Airbags', 0x06: 'Cameras', 0x0D: 'Tailgate', 0x10: 'Gateway', 0x12: 'Engine', 0x18: 'Gearbox', 0x19: 'Four-wheel drive', 0x21: 'Front radar', 0x23: 'Assist sensors', 0x29: 'Brakes and stability', 0x2C: 'Parking sensors', 0x30: 'Steering',
    0x37: 'Audio', 0x38: 'Ride height', 0x39: 'Chassis control', 0x40: 'Body', 0x43: 'Left headlight', 0x44: 'Right headlight', 0x45: 'Driver camera', 0x56: 'Roof', 0x5D: 'Front camera', 0x5E: 'Gear selector', 0x60: 'Instrument cluster',
    0x61: 'Phone and aerial', 0x63: 'Head unit', 0x64: 'Parking', 0x67: 'iDrive controller', 0x6D: 'Seat', 0x76: 'Dampers', 0x78: 'Climate' };
const unitName = (a) => NAMES[a] || ECU[a] || 'Control unit ' + hex(a);
/** what it looks after, for a code without an entry */
const JOBS = { 0x01: 'the airbags and seat belts', 0x06: 'the parking cameras', 0x0D: 'the tailgate', 0x10: 'the messages between the control units', 0x12: 'the engine', 0x18: 'the gearbox', 0x19: 'the four-wheel drive', 0x21: 'the radar behind the front bumper',
    0x23: 'the sensors of the assistance systems', 0x29: 'the brakes and stability control', 0x2C: 'the parking sensors', 0x30: 'the power steering', 0x37: 'the radio, amplifier, speakers and microphones', 0x38: 'the height of the car',
    0x39: 'how the brakes, steering and suspension work together', 0x40: 'the doors, windows, lights, mirrors, wipers and keys', 0x43: 'the left headlight', 0x44: 'the right headlight', 0x45: 'the camera that watches the driver', 0x56: 'the roof panel and inside lights',
    0x5D: 'the camera behind the windscreen', 0x5E: 'the gear selector', 0x60: 'the instrument cluster and head-up display', 0x61: 'the mobile connection and emergency call', 0x63: 'the head unit and centre screen', 0x64: 'parking',
    0x67: 'the iDrive controller', 0x6D: 'a front seat', 0x76: 'the adaptive dampers', 0x78: 'the heating and air conditioning' };
/** where a fault that is there now belongs in a workshop */
const SAFETY = [0x01, 0x18, 0x23, 0x29, 0x30, 0x39];
/** the types with a code list of their own that was looked at */
const TYPES = { 0x2C: ['0F1560', '0F18E0', '0F18E8', '0F1B60', '0F2170', '0F26F0', '0F2B40'], 0x37: ['0F14D0', '0F14E0', '0F1520', '0F1530', '0F18D0', '0F19B0', '0F1B70', '0F1E50', '0F2590'], 0x40: ['0F1001', '0F16B0', '0F19C0', '0F2050', '0F2680'],
    0x5D: ['0F1350', '0F1840', '0F2160', '0F24F0', '0F2AB0', '0F2AC0', '0F3090'], 0x5E: ['0F12A0', '0F1580', '0F1900', '0F1D80', '0F1DA0', '0F2260', '0F2262', '0F2268', '0F2560', '0F26A0', '0F26A8', '0F2CD0', '0F2E20', '0F3050'] };

const CLEAR = 'Clear it once. If it comes back, have it checked.', WIRE = 'Clear it once. If it comes back, have the wiring and its plug checked.';
const ENTRY = {
    '63:B7F8E5': ['Debugging mode is on', 'The head unit is in its debugging mode. This is normal while root access is being set up.', 'Nothing. It goes once debugging mode is turned off.'],
    '63:B7F8F9': ['Head unit restarted', 'The head unit restarted by itself at some point.', 'Nothing if it happened once. If it keeps coming back, note what you were doing when the screen went black.'],
    '12:CDBA3B': ['Fuel level message missing', 'The engine unit did not get the fuel level and range from another control unit.', 'Clear it once. If it comes back, have the wiring and the unit that sends it checked.'],
    '*:D16DEC': ['Assistance message missing', 'The front radar did not get a message about the assistance systems from the brakes or the assist sensors.', 'Look for codes in the brakes and assist sensors first. Theirs is usually the cause.'],
    '*:D16E01': ['Chassis message missing', 'The front radar did not get the car\'s acceleration from the brakes or the chassis control.', 'Look for codes in the brakes first. Theirs is usually the cause.'],
};
const G = [];
/** one group: the unit, its types, and { code: [text, means, todo] } */
const group = (addr, types, list) => { const m = {}; Object.keys(list).forEach((k) => k.split(' ').forEach((c) => { m[c] = list[k]; })); G.push({ addr, types, list: m }); };
const BODY = ['0F2680'], PARK = ['0F26F0'], SOUND = ['0F2590'], CAM = ['0F2AB0', '0F2AC0', '0F3090'];

/* ---------- body: mirrors, keys, wipers, lights, battery ---------- */
[['4', 'Left', 'left'], ['5', 'Right', 'right']].forEach(([n, Side, side]) => {
    const p = '8042' + n, m = 'The ' + side + ' door mirror', look = 'Try the ' + side + ' mirror: adjust it, fold it, and feel if the glass warms up. ', l = {};
    l[p + '3'] = [Side + ' mirror: motor', m + ' reports a fault in the motor that moves its glass.', look + CLEAR];
    l[p + '4'] = [Side + ' mirror: folding', m + ' reports a fault in its folding motor.', look + CLEAR];
    l[p + '5'] = [Side + ' mirror: position sensor', m + ' cannot tell where its glass points, so it may not return to a saved position.', look + CLEAR];
    l[p + '6'] = [Side + ' mirror: heating or dimming', 'The heating or the automatic dimming of the ' + side + ' door mirror reports a fault. The code does not say which of the two.', look + CLEAR];
    l[p + '7'] = [Side + ' mirror: end of travel', m + ' did not reach the end of its travel. Ice, dirt or a knock can cause this.', look + CLEAR];
    l[p + '8'] = [Side + ' mirror: lane warning', 'The lane warning reports a fault in the ' + side + ' door mirror.', CLEAR];
    group(0x40, BODY, l);
});
group(0x40, BODY, {
    '804260': ['Door mirrors: voltage too high', 'A door mirror was supplied with too much voltage.', 'Look for codes about the battery first.'],
    '804261': ['Door mirrors: voltage too low', 'A door mirror was supplied with too little voltage.', 'Look for codes about the battery first.'],
    '804262': ['Door mirrors: folding paused', 'The mirrors were folded so often in a row that the car paused it.', 'Nothing. It works again after a short wait.'],
    '804265': ['Door mirror too hot', 'A door mirror became too hot.', CLEAR],
    '804340 804341': ['Mirror heating: wiring', 'The wiring of the door mirror heating reports a fault.', WIRE],
    '804443 804444 804447 80444A': ['Inside mirror: sensor or electronics', 'The inside mirror reports a fault in itself.', 'Check that it still dims at night. ' + CLEAR],
    '804448 804449': ['Inside mirror: dimming', 'The automatic dimming of the inside mirror reports a fault in its wiring.', WIRE],
    '804082': ['Remote engine start: not ready', 'The car had a fault while preparing to start or run the engine with nobody driving, such as from the app or key.', 'Nothing if you do not use remote start. Otherwise try it once, then clear the code.'],
    '804083 804084': ['Clutch signal', 'The signal that says the clutch is pressed is wrong or missing.', WIRE],
    '804087 804088 804089 80408A': ['Start button: sensor', 'One of the two sensors in the start button reports a fault.', CLEAR],
    '804098 804099': ['Start button: stuck', 'One of the two sensors in the start button says that it is always pressed.', 'Check that the button moves freely. ' + CLEAR],
    '804101 804103 804105 804107 804109 804111 804113 804117 804119 804133': ['Key aerial', 'One of the aerials that find the key reports a fault. Keyless entry or starting may not always work.', WIRE],
    '804143': ['Key: a button is stuck', 'A button on a key was pressed for very long.', 'Check the keys, and what they are carried with.'],
    '804415': ['Key battery low', 'The battery in a key is low.', 'Change the battery in the key.'],
    '804280 804281 804282 804283': ['Wipers: wiring', 'The wiring of the windscreen wiper motor reports a fault.', 'Try the wipers at every speed. ' + WIRE],
    '804293': ['Wipers: blocked', 'The windscreen wipers could not move. Ice or snow can cause this.', 'Free the wipers and try them. ' + CLEAR],
    '804289 804295': ['Washer pump: wiring', 'The wiring of the windscreen washer pump reports a fault.', 'Try the washers. ' + WIRE],
    '804342 804343': ['Washer jet heating: wiring', 'The wiring of the heated washer jets reports a fault.', WIRE],
    '804484 804487': ['Rain sensor', 'The rain sensor behind the windscreen reports a fault, or was not set up after a new windscreen.', 'Try the automatic wipers. ' + CLEAR],
    '804486 804488': ['Light sensor', 'The sensor that switches the headlights on reports a fault or is not set up.', 'Check that the automatic lights work. ' + CLEAR],
    '804180 804182 804186 804192 804194': ['Left front light: wiring', 'A light in the left headlight reports a fault in its supply.', 'Check the left headlight. ' + WIRE],
    '804181 804183 804187 804193 804195': ['Right front light: wiring', 'A light in the right headlight reports a fault in its supply.', 'Check the right headlight. ' + WIRE],
    '804862 804863 804864 804872 804873 804874': ['Brake light', 'One of the brake lights reports a fault.', 'Check all brake lights before you drive on. ' + CLEAR],
    '804865 804866 804876 804877': ['Rear indicator', 'One of the rear indicators reports a fault.', 'Check the rear indicators. ' + CLEAR],
    '804867': ['Number plate light', 'The number plate light has a short circuit.', WIRE],
    '804887 804888 804889 804890': ['Light carpet', 'The light on the ground beside the car reports a fault.', CLEAR],
    '804900 804902 804905 804907 804908': ['Passenger seat heating', 'The heating of the front passenger seat reports a fault.', 'Leave it off if it gets too warm. ' + CLEAR],
    '030E00 030E01': ['Battery was nearly empty', 'The 12 volt battery was very low at some point.', 'Drive for an hour or charge the battery, then clear the code. If it comes back, have the battery tested.'],
    '030E03': ['Voltage was too high', 'The car measured too much voltage.', CLEAR],
    '030E04 030E08 030E09': ['Voltage was too low', 'The 12 volt battery was low, so other units may have stored codes at the same time.', 'Charge the battery, then clear the codes. If they come back, have the battery tested.'],
    '030E06 030E07': ['Equipment switched off to save power', 'The car switched something off or down to save the 12 volt battery.', 'Charge the battery or drive for an hour. If it comes back, have the battery tested.'],
    '030E0A': ['Charging fault', 'The alternator or the converter that charges the 12 volt battery reports a fault.', 'Have it checked soon.'],
    '030E41 030E44 030E45': ['Battery weak', 'The car judges that the 12 volt battery is worn or empty.', 'Have the battery tested.'],
});
[['03003', 'Driver window'], ['0300B', 'Passenger window']].forEach(([p, w]) => {
    const l = {}; l[p + '1 ' + p + '3'] = [w + ': electronics', 'The electronics of this window report a fault.', 'Try the window. ' + CLEAR];
    l[p + '2'] = [w + ': not set up', 'This window does not know its end positions. This can happen after the battery was disconnected.', 'Close the window fully and hold the switch for a moment, then open it fully and hold again.']; group(0x40, BODY, l);
});

/* ---------- parking sensors: ten places, the same six faults in each ---------- */
const SPOT = [['80319', 'left side, front', '803266'], ['8031A', 'front, outer left', '803267'], ['8031B', 'front, centre left', '803268'], ['8031C', 'front, centre right', '803269'], ['8031D', 'front, outer right', '803270'], ['8031E', 'right side, front', '803272'],
    ['8031F', 'left side, rear', '803260'], ['80320', 'rear, outer left', '803261'], ['80321', 'rear, centre left', '803262'], ['80322', 'rear, centre right', '803263'], ['80323', 'rear, outer right', '803264'], ['80324', 'right side, rear', '803265']];
SPOT.forEach(([p, where, blind]) => {
    const l = {}, one = 'The parking sensor at the ' + where;
    l[[0, 1, 2].map((n) => p + n).join(' ')] = ['Sensor ' + where + ': wiring', one + ' has a fault in its wiring.', WIRE];
    l[p + '3'] = ['Sensor ' + where + ': fitting', one + ' sits wrongly or its face is damaged. Thick paint or a knock can cause this.', 'Look at the sensor. ' + CLEAR];
    l[p + '4'] = ['Sensor ' + where + ': faulty', one + ' reports a fault in itself.', CLEAR];
    l[p + '5'] = ['Sensor ' + where + ': wrong type', one + ' is not the type the car expects.', 'Have the part number checked.'];
    l[blind] = ['Sensor ' + where + ': blocked', one + ' could not see. Dirt, ice, snow or a cover can cause this.', 'Clean the sensor, then clear the code.']; group(0x2C, PARK, l);
});
group(0x2C, PARK, {
    '803206': ['Parking sensors blocked', 'The parking sensors could not see. Dirt, ice, snow or a cover can cause this.', 'Clean the sensors, then clear the code.'],
    '803207': ['Parking sensors: outside noise', 'The sensors heard other ultrasound, such as another car\'s sensors, air brakes or a car wash.', 'Nothing if parking works. If it keeps coming back, clean the sensors and have them checked.'],
    '8031B6 8031B7 8031B8 8031B9': ['Parking sensors: supply', 'The supply of the front or rear parking sensors has a short circuit.', WIRE],
    '803271': ['Parking sound not possible', 'The car could not play the sound that warns of the distance.', 'Check the sound settings, then try parking again.'],
    '803348 803349 80334A 80334B': ['Parking assistant stopped', 'The parking or reversing assistant stopped, because of how it was used or because it reached its limits.', 'Nothing.'],
    '80337B 80337C 80337D': ['Parking unit: internal fault', 'The parking control unit reports a fault in itself.', CLEAR],
    '80337E': ['Parking unit: voltage too low', 'The parking control unit had too little voltage.', 'Look for codes about the battery first.'],
    '80337F': ['Parking unit: voltage too high', 'The parking control unit had too much voltage.', 'Look for codes about the battery first.'],
});

/* ---------- audio ---------- */
[[0x031D01, 'front left'], [0x031D06, 'front right'], [0x031D0B, 'rear left'], [0x031D10, 'rear right'], [0x031D1D, 'front centre'], [0x031D22, 'rear left'], [0x031D27, 'rear right']].forEach(([n, where]) => {
    const l = {}; l[[0, 1, 2, 3].map((i) => '0' + (n + i).toString(16).toUpperCase()).join(' ')] = ['Speaker ' + where + ': wiring', 'A speaker at the ' + where + ' has a broken wire or a short circuit.', 'Move the sound to that corner and listen. ' + WIRE]; group(0x37, SOUND, l);
});
group(0x37, SOUND, {
    '031E00 031E01 031E02 031E03 031E04 031E05': ['Radio aerial', 'The wiring of an FM or AM aerial reports a fault.', 'Check the FM reception. ' + WIRE],
    '031E06 031E07 031E08 031E09 031E0A 031E0B': ['Digital radio aerial', 'The wiring of a digital radio aerial reports a fault.', 'Check the DAB reception. ' + WIRE],
    '031E80 031E83 031E84 031E85 031E86 031E87 031E88 031E89 031E8A 031E8B 031E8C 031E8D 031E8E': ['Microphone: wiring', 'A microphone in the cabin has a broken wire or a short circuit.', 'Try a phone call and voice control. ' + WIRE],
    'B7F500': ['Microphone: not calibrated', 'The audio unit says that a microphone has not been calibrated. The code does not say which one or what it affects.', 'Try a phone call and voice control. If both are fine, it can wait until the next workshop visit.'],
    'B7F480 B7F481': ['Extra amplifier: no link', 'The audio unit cannot talk to the extra amplifier, or its software does not fit.', CLEAR],
    'B7F490 B7F555': ['Audio unit restarted', 'The audio unit restarted by itself.', 'Nothing if it happened once.'],
    'B7F491 B7F492': ['Audio unit too hot', 'The audio unit became too hot or cannot measure its temperature.', CLEAR],
    'B7F493 B7F494 B7F495 B7F496 B7F497': ['Audio unit: internal fault', 'The audio unit reports a fault in itself.', CLEAR],
    'B7F499': ['Audio unit: voltage too low', 'The audio unit had too little voltage.', 'Look for codes about the battery first.'],
    'B7F49A': ['Audio unit: voltage too high', 'The audio unit had too much voltage.', 'Look for codes about the battery first.'],
    'B7F4E0 B7F4E1 B7F4E2 B7F4E3 B7F4E4': ['Drive sounds: settings', 'The settings of the sounds the car makes while driving are not valid.', 'It may follow a change in coding. Otherwise have it checked.'],
});

/* ---------- front camera ---------- */
group(0x5D, CAM, {
    '7E00A0 7E00A7 7E00AE': ['Front camera: calibration', 'The front camera is not calibrated or sits wrongly. This can follow a new windscreen.', 'Drive on a road with clear lane lines for a while. If it stays, have the camera calibrated.'],
    '7E0190 7E0197': ['Front camera: view blocked', 'The front camera could not see. Low sun, dirt, ice or mist on the windscreen can cause this.', 'Clean the windscreen in front of the camera, then clear the code.'],
    '7E0280 7E0287': ['Front camera: window heater', 'The heater that keeps the glass in front of the camera clear reports a fault.', WIRE],
    '7F5D88': ['Front camera: heater turned down', 'The heater in front of the camera runs with less power.', CLEAR],
    '7F5D80 7F5D81': ['Front camera: too hot or too cold', 'The front camera was outside its temperature range.', 'Nothing if it happened once.'],
    '7F5D84 7F5D85': ['Front camera: internal fault', 'The front camera\'s control unit reports a fault in itself.', CLEAR],
    'BA0ACA BA0ACB BA0ACC BA0ACD': ['Lane warnings limited', 'The lane change or lane departure warning was not available, or only partly.', 'Look for the camera\'s other codes. They usually hold the cause.'],
});

/* ---------- engine, gearbox, brakes, steering, airbags, climate and more: codelist.js ---------- */
MORE.forEach((g) => { TYPES[g.addr] = g.seen; g.list.forEach((r) => group(g.addr, g.types, { [r[3]]: r.slice(0, 3) })); });

/* ---------- the same number in every unit: 02, the unit's address, and what it is ---------- */
const COMMON = {
    '00': ['transport mode', 'is still in the mode for transport from the factory.', 'Have it checked. Some functions stay off in this mode.'],
    '08 0A 0B 0C': ['coding', 'has no valid settings for this car. This can follow a repair, an update or a change in coding.', 'If something was coded, check that. Otherwise have the unit coded again.'],
    '42 43': ['voltage too high', 'measured too much voltage in the car.', 'Look for codes about the battery first.'],
    '44 45': ['voltage too low', 'measured too little voltage in the car.', 'Charge the battery, then clear the codes. If they come back, have the battery tested.'],
    '70 71 72': ['secure link', 'reports that its protected link to the other units is not set up or failed.', CLEAR],
    '80': ['certificates missing', 'does not have the certificates it uses to prove what it is.', 'It may follow a new unit or software. Otherwise have it checked.'],
    '82': ['feature check failed', 'could not confirm a feature that needs BMW\'s release.', 'It may follow a change in coding or an update. Otherwise have it checked.'],
};
const SAME = {}; Object.keys(COMMON).forEach((k) => k.split(' ').forEach((n) => { SAME[n] = COMMON[k]; }));

const UNSURE = ' This is less certain: the unit did not say which type it is, or it is a type this app does not know.';
/** status: the code's state, so that a code without an entry can still say something useful; undefined: not known, null: from an older scan, so nothing is said about now */
function explain(addr, code, type, status) {
    const name = unitName(addr), e = ENTRY[hex(addr) + ':' + code] || ENTRY['*:' + code];
    if (e) return { text: e[0], means: e[1], todo: e[2], known: true };
    for (const g of G) {
        const q = g.addr === addr && g.list[code]; if (!q) continue;
        const sure = g.types.indexOf(type) >= 0;
        if (!sure && (TYPES[addr] || []).indexOf(type) >= 0) continue;
        return { text: q[0], means: q[1] + (sure ? '' : UNSURE), todo: q[2], known: true };
    }
    const s = code.substr(0, 4) === '02' + hex(addr) && SAME[code.slice(4)];
    if (s) return { text: name + ': ' + s[0], means: 'This control unit (' + name + ') ' + s[1], todo: s[2], known: true };
    const link = /^[C-F]/.test(code);      // the top two bits set: the standard's group for messages between units
    const now = !!(status & 0x81), job = JOBS[addr];
    return { known: false, text: link ? name + ': message or link' : name + ': unknown fault',
        means: 'This app has no description for this code yet. ' + (job ? 'The unit looks after ' + job + '. ' : '') + (link ? 'Codes that start with C, D, E or F are usually about a message another unit should have sent.' : ''),
        todo: (status === null ? '' : now ? (SAFETY.indexOf(addr) >= 0 ? 'The fault is there now. Have it checked soon.' : 'The fault is there now. Check that everything this unit looks after still works.')
            : 'The fault is not there now. Clear it when parked, and see if it comes back.') + (link ? (status === null ? '' : ' ') + 'One flat battery can store many of these.' : '') + (status === null && !link ? '' : ' ') + 'To look it up, search for ' + code + ' and ' + name + '.' };
}
module.exports = { explain, unitName, hex, ENTRY, G, SAME, TYPES };

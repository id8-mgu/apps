'use strict';
// node test_net.js: which network the phone is taken to be on
const assert = require('assert'), { pickNet } = require('../mirrord');
const v4 = (a) => [{ family: 'IPv4', address: a, internal: false }], arp = (i, f) => 'IP address HW type Flags HW address Mask Device\n192.0.2.21 0x1 ' + f + ' phone * ' + i + '\n';
const car = { lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }], eth0: v4('192.0.2.8'), tun0: v4('192.0.2.9'), wlan_bridge: v4('192.0.2.20') }, both = Object.assign({ wlan1: v4('172.20.10.4') }, car);
assert.strictEqual(pickNet(car, '').iface, 'wlan_bridge');
assert.strictEqual(pickNet(both, '').iface, 'wlan1');
assert.strictEqual(pickNet(both, arp('wlan_bridge', '0x2')).iface, 'wlan_bridge');
assert.strictEqual(pickNet(both, arp('wlan_bridge', '0x0')).iface, 'wlan1');
assert.strictEqual(pickNet({ eth0: car.eth0, tun0: car.tun0 }, ''), null);
console.log('networks: ok');

'use strict';

const assert = require('assert');
const { describe, it } = require('node:test');
const ProtocolParser = require('../ProtocolParser');

// Builds the data part of a 0x00 0xDE ("operating hours") response.
// Byte order according to the protocol description (high byte first):
//  0-2 away, 3-5 low, 6-8 middle (3 bytes each), 9-10 frost protection, 11-12 preheating,
//  13-14 bypass open, 15-16 filter (2 bytes each), 17-19 high (3 bytes)
const hoursData = (values) => {
    const data = Buffer.alloc(20);
    const write = (pos, len, value) => data.writeUIntBE(value, pos, len);
    write(0, 3, values.away || 0);
    write(3, 3, values.low || 0);
    write(6, 3, values.middle || 0);
    write(9, 2, values.frostProtection || 0);
    write(11, 2, values.preHeating || 0);
    write(13, 2, values.bypassOpen || 0);
    write(15, 2, values.filter || 0);
    write(17, 3, values.high || 0);
    return data;
};

const parseHours = (values) => new ProtocolParser().parseData(hoursData(values), Buffer.from([0x00, 0xDE]));

describe('getOperatingHours response (0x00 0xDE)', function () {
    it('maps every counter to the right field', function () {
        const values = { away: 2776, low: 11791, middle: 103177, frostProtection: 114, preHeating: 7,
            bypassOpen: 1234, filter: 6494, high: 3129 };
        const res = parseHours(values);
        Object.keys(values).forEach((name) => {
            assert.strict.equal(res[name].value, values[name], name);
            assert.strict.equal(res[name].unit, 'h', name);
        });
    });

    it('reads the 2 byte counters unsigned (values >= 32768 h, seen on a real unit)', function () {
        // a ComfoAir 350 reported 0x98F4 for "bypass open", which was shown as -26380 before
        assert.strict.equal(parseHours({ bypassOpen: 39156 }).bypassOpen.value, 39156);
        ['frostProtection', 'preHeating', 'bypassOpen', 'filter'].forEach((name) => {
            assert.strict.equal(parseHours({ [name]: 0xFFFF })[name].value, 65535, name);
        });
    });
});

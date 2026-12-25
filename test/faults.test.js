'use strict';

const assert = require('assert');
const { describe, it } = require('node:test');
const ProtocolParser = require('../ProtocolParser');

// Builds the data part of a 0x00 0xDA ("operating faults") response.
// Byte order according to the protocol description:
//  0 current A, 1 current E, 2 last A, 3 last E, 4 penultimate A, 5 penultimate E,
//  6 antepenultimate A, 7 antepenultimate E, 8 filter, 9-12 EA (current .. antepenultimate),
//  13-16 A high (current .. antepenultimate)
const faultData = (bytes) => {
    const data = Buffer.alloc(17);
    Object.keys(bytes).forEach((pos) => { data[pos] = bytes[pos]; });
    return data;
};

const parseFaults = (bytes) => new ProtocolParser().parseData(faultData(bytes), Buffer.from([0x00, 0xDA]));

describe('getFaults response (0x00 0xDA)', function () {
    it('returns "A0" and 0 if there is no error', function () {
        const res = parseFaults({});
        ['current', 'last', 'penultimate', 'antepenultimate'].forEach((slot) => {
            assert.strict.equal(res[`${slot}ErrorA`].value, 'A0');
            assert.strict.equal(res[`${slot}ErrorE`].value, 0);
            assert.strict.equal(res[`${slot}ErrorEA`].value, 0);
            assert.strict.equal(res[`${slot}ErrorAHigh`].value, 0);
        });
        assert.strict.equal(res.replaceFilter.value, false);
    });

    it('returns the right number for every single error A bit (A1 ... A8)', function () {
        for (let bit = 0; bit < 8; bit++) {
            assert.strict.equal(parseFaults({ 0: 1 << bit }).currentErrorA.value, `A${bit + 1}`);
        }
    });

    it('returns the highest error A if there are several', function () {
        assert.strict.equal(parseFaults({ 0: 0x13 }).currentErrorA.value, 'A5');
    });

    it('returns bytes >= 0x80 as positive numbers (E8, EA8, A0)', function () {
        const res = parseFaults({ 1: 0x80, 9: 0x80, 13: 0x80 });
        assert.strict.equal(res.currentErrorE.value, 0x80);
        assert.strict.equal(res.currentErrorEA.value, 0x80);
        assert.strict.equal(res.currentErrorAHigh.value, 0x80);
    });

    it('maps every byte to the right field', function () {
        const res = parseFaults({ 0: 0x02, 1: 0x04, 2: 0x08, 3: 0x10, 4: 0x20, 5: 0x40, 6: 0x01, 7: 0x02,
            8: 0x01, 9: 0x01, 10: 0x02, 11: 0x04, 12: 0x08, 13: 0x10, 14: 0x20, 15: 0x40, 16: 0x80 });
        assert.strict.equal(res.currentErrorA.value, 'A2');
        assert.strict.equal(res.currentErrorE.value, 0x04);
        assert.strict.equal(res.lastErrorA.value, 'A4');
        assert.strict.equal(res.lastErrorE.value, 0x10);
        assert.strict.equal(res.penultimateErrorA.value, 'A6');
        assert.strict.equal(res.penultimateErrorE.value, 0x40);
        assert.strict.equal(res.antepenultimateErrorA.value, 'A1');
        assert.strict.equal(res.antepenultimateErrorE.value, 0x02);
        assert.strict.equal(res.replaceFilter.value, true);
        assert.strict.equal(res.currentErrorEA.value, 0x01);
        assert.strict.equal(res.lastErrorEA.value, 0x02);
        assert.strict.equal(res.penultimateErrorEA.value, 0x04);
        assert.strict.equal(res.antepenultimateErrorEA.value, 0x08);
        assert.strict.equal(res.currentErrorAHigh.value, 0x10);
        assert.strict.equal(res.lastErrorAHigh.value, 0x20);
        assert.strict.equal(res.penultimateErrorAHigh.value, 0x40);
        assert.strict.equal(res.antepenultimateErrorAHigh.value, 0x80);
    });
});

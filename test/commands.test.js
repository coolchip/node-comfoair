'use strict';

const assert = require('assert').strict;
const { describe, it } = require('node:test');
const { encode, list } = require('../commands');

const hex = (name, params) => encode(name, params).toString('hex');

describe('encode', () => {
    it('builds every reading command', () => {
        const commands = Object.fromEntries(list().filter(({ arg }) => arg.length === 0).map(({ name }) => [name, hex(name, {})]));
        assert.deepEqual(commands, {
            getBootloaderVersion: '07f000670014070f',
            getFirmwareVersion: '07f000690016070f',
            getFlapState: '07f0000d00ba070f',
            getFanState: '07f0000b00b8070f',
            getBypassControllerState: '07f000df008c070f',
            getOperatingHours: '07f000dd008a070f',
            getVentilationLevel: '07f000cd007a070f',
            getTemperatures: '07f000d1007e070f',
            getTemperatureStates: '07f0000f00bc070f',
            getFaults: '07f000d90086070f',
            getConnectorBoardVersion: '07f000a1004e070f',
            getInputs: '07f0000300b0070f',
            getSensorData: '07f000970044070f',
            getDelays: '07f000c90076070f',
            getStatus: '07f000d50082070f',
            getPreheaterState: '07f000e1008e070f',
            getHeaterSettings: '07f000eb0098070f'
        });
        assert.equal(hex('getFaults', undefined), commands.getFaults);
    });

    it('rejects unknown commands', () => {
        ['foo', undefined, 'toString'].forEach((name) => assert.throws(() => encode(name, {}), /unknown/));
    });

    it('setLevel', () => {
        const values = { auto: 0, away: 1, 0: 1, low: 2, 1: 2, middle: 3, 2: 3, high: 4, 3: 4 };
        Object.entries(values).forEach(([level, value]) => assert.equal(encode('setLevel', { level })[5], value));
        assert.equal(encode('setLevel', { level: 2 })[5], 3);
        assert.equal(hex('setLevel', { level: 'away' }), '07f00099010148070f');
        ['foo', '', 4, 'toString'].forEach((level) => assert.throws(() => encode('setLevel', { level }), /unknown level/));
        [{}, null, undefined].forEach((params) => assert.throws(() => encode('setLevel', params), /level not set/));
    });

    it('setComfortTemperature', () => {
        assert.equal(encode('setComfortTemperature', { temperature: 21 })[5], 82);
        assert.equal(encode('setComfortTemperature', { temperature: 19.5 })[5], 79);
        assert.equal(encode('setComfortTemperature', { temperature: '19' })[5], 78);
        [39, '39.00', 9, -1].forEach((temperature) => {
            assert.throws(() => encode('setComfortTemperature', { temperature }), /between 10 and 30/);
        });
        [undefined, null, '', 'warm', NaN].forEach((temperature) => {
            assert.throws(() => encode('setComfortTemperature', { temperature }), /invalid value for temperature/);
        });
    });

    it('setVentilationLevel', () => {
        const params = {
            exhaustAway: 15, exhaustLow: '35', exhaustMiddle: 50, exhaustHigh: 70,
            supplyAway: 16, supplyLow: 36, supplyMiddle: 51, supplyHigh: 71
        };
        assert.deepEqual([...encode('setVentilationLevel', params)].slice(5, 13), [15, 35, 50, 16, 36, 51, 70, 71]);
        assert.deepEqual([...encode('setVentilationLevel', { ...params, exhaustAway: -5, supplyHigh: 120 })].slice(5, 13),
            [0, 35, 50, 16, 36, 51, 70, 100]);
        Object.keys(params).forEach((name) => {
            assert.throws(() => encode('setVentilationLevel', { ...params, [name]: undefined }), new RegExp(name));
        });
    });

    it('doubles 0x07 in the data section only', () => {
        const levels = {
            exhaustAway: 7, exhaustLow: 7, exhaustMiddle: 50, exhaustHigh: 70,
            supplyAway: 15, supplyLow: 35, supplyMiddle: 50, supplyHigh: 7
        };
        const frame = hex('setVentilationLevel', levels);
        assert.match(frame, /^07f000cf0807070707320f2332460707..070f$/);
    });

    it('reset', () => {
        const data = (params) => [...encode('reset', params)].slice(5, 9);
        assert.deepEqual(data({ resetFaults: true }), [1, 0, 0, 0]);
        assert.deepEqual(data({ resetFilterTimer: 'true', resetSettings: 'false' }), [0, 0, 0, 1]);
        assert.throws(() => encode('reset', { resetSettings: 'no' }), /invalid value for resetSettings/);
    });

    const data = (name, params) => [...encode(name, params)].slice(5, -3);

    it('setDelays', () => {
        const params = {
            bathroomSwitchOnDelay: 1, bathroomSwitchOffDelay: 30, l1OffDelay: 2, boostVentilation: '31',
            filterInterval: 26, rfHighTimeShort: 10, rfHighTimeLong: 32, cookerHoodOffDelay: 255
        };
        assert.deepEqual(data('setDelays', params), [1, 30, 2, 31, 26, 10, 32, 255]);
        Object.keys(params).forEach((name) => {
            [undefined, -1, 256, 1.5, 'x'].forEach((value) => {
                assert.throws(() => encode('setDelays', { ...params, [name]: value }), new RegExp(name));
            });
        });
    });

    it('setHeaterSettings', () => {
        const params = {
            groundHeatExchangerLow: 8, groundHeatExchangerHigh: 23, groundHeatExchangerSpeedUp: 0,
            cookerHoodSpeedUp: 10, heaterTemperature: 18
        };
        assert.deepEqual(data('setHeaterSettings', params), [8, 23, 0, 10, 18]);
        Object.keys(params).forEach((name) => {
            [undefined, -1, 101].forEach((value) => {
                assert.throws(() => encode('setHeaterSettings', { ...params, [name]: value }), new RegExp(name));
            });
        });
        assert.throws(() => encode('setHeaterSettings', { ...params, heaterTemperature: 18.5 }), /integer/);
    });

    it('setRs232Mode', () => {
        const modes = { end: 0, pcOnly: 1, pcMaster: 3, pcLog: 4, 0: 0, 1: 1, 3: 3, 4: 4 };
        Object.entries(modes).forEach(([mode, value]) => assert.deepEqual(data('setRs232Mode', { mode }), [value]));
        assert.deepEqual(data('setRs232Mode', { mode: 3 }), [3]);
        ['foo', 2, '', 'toString'].forEach((mode) => assert.throws(() => encode('setRs232Mode', { mode }), /unknown mode/));
        assert.throws(() => encode('setRs232Mode', {}), /mode not set/);
    });
});

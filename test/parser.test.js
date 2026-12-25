'use strict';

const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');
const ProtocolParser = require('../ProtocolParser');
const { buildFrame, sequences } = require('../protocol');

const parse = (chunks, config) => {
    const parser = new ProtocolParser(config);
    chunks.forEach((chunk) => parser.write(Buffer.from(chunk)));
    const frames = [];
    for (let frame = parser.read(); frame !== null; frame = parser.read()) frames.push(frame);
    return frames;
};

const values = (frame) => Object.fromEntries(
    Object.entries(frame.payload).filter(([name]) => name !== 'description').map(([name, { value }]) => [name, value])
);

const parseResponse = (code, data) => {
    const frames = parse([buildFrame([0x00, code], data)]);
    assert.equal(frames.length, 1);
    assert.equal(frames[0].valid, true, frames[0].error);
    return values(frames[0]);
};

describe('recordings of a real ComfoAir 350', () => {
    const parseSample = (name) => {
        const frames = parse([fs.readFileSync(path.join(__dirname, '..', 'samples', `${name}.bin`))]);
        assert.deepEqual(frames[0], { type: 'ACK', valid: true });
        assert.equal(frames.length, 2);
        assert.equal(frames[1].valid, true, frames[1].error);
        return frames[1];
    };

    it('firmware version', () => {
        assert.deepEqual(parseSample('firmwareVersion'), {
            type: 'RES',
            valid: true,
            payload: {
                description: 'Firmware version',
                major: { value: 3, label: 'Version Major' },
                minor: { value: 60, label: 'Version Minor' },
                beta: { value: 32, label: 'Beta' },
                deviceName: { value: 'CA350 luxe', label: 'Device name' }
            }
        });
    });

    it('fan state', () => {
        assert.deepEqual(values(parseSample('fanState')), {
            supplyAir: 35, outgoingAir: 35, rotationsSupply: 1142, rotationsOutgoing: 1123
        });
    });

    it('temperatures', () => {
        assert.deepEqual(values(parseSample('temperatures')), {
            comfort: 21,
            outsideAir: 6.5,
            supplyAir: 18.5,
            outgoingAir: 18.5,
            exhaustAir: 9,
            sensorConnected: {
                'outside air': true,
                'supply air': true,
                'outgoing air': true,
                'outgoning air': true,
                'exhaust air': true,
                'ground heat exchanger': false,
                'preheater': false,
                'cooker hood': false
            },
            groundHeatExchanger: 0,
            preheating: 0,
            cookerHood: 0
        });
    });

    it('temperature states', () => {
        assert.deepEqual(values(parseSample('tempState')), {
            outsideAir: 6.5, supplyAir: 18.5, outgoingAir: 18.5, exhaustAir: 9
        });
    });

    it('operating hours', () => {
        assert.deepEqual(values(parseSample('operatingHours')), {
            away: 13322, low: 12748, middle: 7649, frostProtection: 661, preHeating: 0, bypassOpen: 10008, filter: 1484, high: 1057
        });
    });

    it('faults', () => {
        const faults = values(parseSample('faults'));
        assert.equal(faults.currentErrorA, 'A0');
        assert.equal(faults.currentErrorE, 0);
        assert.equal(faults.replaceFilter, false);
    });
});

describe('values', () => {
    // answers of a real ComfoAir 350
    const recorded = (hex) => {
        const [frame] = parse([Buffer.from(hex, 'hex')]);
        assert.equal(frame.valid, true, frame.error);
        return values(frame);
    };
    const active = (flags) => Object.keys(flags).filter((name) => flags[name]);

    it('reads the status', () => {
        const status = recorded('07f000d60b000101020000000000000092070f');
        assert.deepEqual([status.preheaterPresent, status.bypassPresent, status.type, status.size], [false, true, 'left', 'small']);
        assert.deepEqual([status.enthalpy, status.groundHeatExchanger], ['absent', 'absent']);
        assert.deepEqual([...active(status.options), ...active(status.activeMenus)], []);

        const other = parseResponse(0xD6, [1, 0, 2, 1, 0x43, 0, 0x81, 0x02, 0x41, 2, 1]);
        assert.deepEqual([other.type, other.size, other.enthalpy, other.groundHeatExchanger], ['right', 'large', 'without sensor', 'controlled']);
        assert.deepEqual(active(other.options), ['fireplace', 'cooker hood', 'heater PWM mode']);
        assert.deepEqual(active(other.activeMenus), ['P10', 'P17', 'P19', 'P90', 'P96']);
    });

    it('reads the delays', () => {
        assert.deepEqual(recorded('07f000ca08001e001e1a0a1e00fd070f'), {
            bathroomSwitchOnDelay: 0, bathroomSwitchOffDelay: 30, l1OffDelay: 0, boostVentilation: 30,
            filterInterval: 26, rfHighTimeShort: 10, rfHighTimeLong: 30, cookerHoodOffDelay: 0
        });
    });

    it('reads the state of the preheater', () => {
        assert.deepEqual(recorded('07f000e2060200000000039a070f'), {
            preheat: 'Unknown', frostProtection: false, preheating: false, frostMinutes: 0, frostSafety: 3
        });
        assert.deepEqual(parseResponse(0xE2, [1, 1, 1, 1, 2, 4]), {
            preheat: 'Open', frostProtection: true, preheating: true, frostMinutes: 258, frostSafety: 'safe'
        });
    });

    it('reads the inputs', () => {
        const inputs = parseResponse(0x04, [2, 0x12]);
        assert.deepEqual([active(inputs.levelSwitch), active(inputs.switches)], [['L2'], ['cooker hood', 'bathroom 2']]);
    });

    it('reads the sensor data', () => {
        assert.equal(recorded('07f0009814000000000000000000000000000000000000000059070f').enthalpyTemperature, -20);
        const sensors = parseResponse(0x98, [82, 45, 3, 4, 5, 240, 0, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
        assert.deepEqual(Object.values(sensors), [21, 45, 3, 4, 5, 2880, 0, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
        assert.deepEqual([sensors.analog2ExhaustDesired, sensors.analog3, sensors.analog4ExhaustDesired], [11, 12, 17]);
    });

    it('reads the heater settings', () => {
        assert.deepEqual(recorded('07f000ec08070717000a00001205e0070f'), {
            groundHeatExchangerLow: 7, groundHeatExchangerHigh: 23, groundHeatExchangerSpeedUp: 0, cookerHoodSpeedUp: 10,
            heaterPower: 0, heaterPowerI: 0, heaterTemperature: 18
        });
    });

    it('reads the version of the connector board', () => {
        assert.deepEqual(recorded('07f000a20e03164c757865204341333530000050070f'), {
            major: 3, minor: 22, deviceName: 'Luxe CA350', versionCcEase: '0.0', versionCcLuxe: '0.0'
        });
        assert.equal(parseResponse(0xA2, [3, 22, ...Buffer.from('Luxe CA350'), 0x12, 0]).versionCcEase, '1.2');
    });

    it('reads temperatures above 43.5 °C', () => {
        assert.equal(parseResponse(0xD2, [0x80, 0xFF, 0, 0, 0, 0, 0, 0, 0]).comfort, 44);
    });

    it('returns 0 rpm if the fan stands still', () => {
        assert.equal(parseResponse(0x0C, [0, 0, 0, 0, 0, 0]).rotationsSupply, 0);
    });

    it('returns undefined if the bypass position is unknown', () => {
        assert.equal(parseResponse(0x0E, [0xFF, 1, 0, 0]).bypass, undefined);
    });

    it('reads the flap state', () => {
        assert.deepEqual(parseResponse(0x0E, [50, 1, 2, 3]), {
            bypass: 50, preheat: 'Open', bypassMotorCurrent: 2, preheatMotorCurrent: 3
        });
    });

    it('reads the bypass controller state', () => {
        assert.deepEqual(parseResponse(0xE0, [0, 0, 1, 2, 3, 0, 1]), {
            ignore: 0, bypassCoefficient: 1, bypassLevel: 2, bypassAdjustment: 3, summerMode: 'summer'
        });
    });

    it('reads the ventilation levels', () => {
        assert.deepEqual(parseResponse(0xCE, [15, 35, 50, 16, 36, 51, 20, 21, 2, 1, 70, 71]), {
            exhaustAway: 15, exhaustLow: 35, exhaustMiddle: 50,
            supplyAway: 16, supplyLow: 36, supplyMiddle: 51,
            exhaustCurrent: 20, supplyCurrent: 21, currentLevel: 2, supplyFanRunning: true,
            exhaustHigh: 70, supplyHigh: 71
        });
    });

    it('returns an empty payload for unknown responses', () => {
        assert.deepEqual(parseResponse(0x3C, [1, 2]), {});
    });
});

describe('framing', () => {
    const fanState = (supply, outgoing) => buildFrame([0x00, 0x0C], [supply, outgoing, 5, 0, 5, 0]);

    it('reads every combination of two successive data bytes', () => {
        for (let a = 0; a < 256; a++) {
            for (let b = 0; b < 256; b++) {
                const { supplyAir, outgoingAir } = parseResponse(0x0C, [a, b, 5, 0, 5, 0]);
                assert.deepEqual([supplyAir, outgoingAir], [a, b]);
            }
        }
    });

    it('reads data with a length of 7, starting with 0x0F', () => {
        assert.equal(parseResponse(0xE0, [0x0F, 0, 1, 2, 3, 0, 1]).bypassLevel, 2);
    });

    it('reads a frame with a doubled checksum', () => {
        // checksum: 173 + 0x0C + 6 + 0x47 + 1 = 0x107
        const frame = buildFrame([0x00, 0x0C], [0x47, 1, 0, 0, 0, 0]);
        assert.equal(frame.at(-3), 0x07);
        const doubled = Buffer.concat([frame.subarray(0, -2), Buffer.from([0x07]), frame.subarray(-2)]);
        assert.equal(parse([frame, sequences.ack])[0].valid, true);
        assert.deepEqual(parse([doubled, sequences.ack]).map(({ valid }) => valid), [true, true]);
    });

    it('does not care about how the data is split', () => {
        const stream = Buffer.concat([sequences.ack, fanState(7, 15), Buffer.from([1, 2, 7]), fanState(7, 7)]);
        const expected = parse([stream]);
        assert.deepEqual(expected.map(({ type, valid }) => [type, valid]), [['ACK', true], ['RES', true], ['RES', true]]);
        assert.deepEqual(parse([...stream].map((byte) => [byte])), expected);
    });

    it('reports a wrong checksum and goes on', () => {
        const broken = fanState(10, 20);
        broken[5] = 11;
        const frames = parse([broken, fanState(10, 20)]);
        assert.deepEqual(frames[0], { type: 'RES', valid: false, payload: {}, error: 'Checksum is invalid' });
        assert.equal(frames[1].valid, true);
    });

    it('reports a wrong length and goes on', () => {
        [3, 9].forEach((length) => {
            const broken = fanState(10, 20);
            broken[4] = length;
            const frames = parse([broken, fanState(10, 20)]);
            assert.deepEqual(frames.map(({ valid, error }) => [valid, error]), [[false, 'Invalid frame length'], [true, undefined]]);
        });
    });

    it('reports a length of zero and goes on', () => {
        const frames = parse([[0x07, 0xF0, 0x00, 0x0C, 0x00, 0x00, 0x05, 0x07, 0x0F], fanState(10, 20)]);
        assert.deepEqual(frames.map(({ valid, error }) => [valid, error]), [[false, 'Frame length is null'], [true, undefined]]);
    });

    it('finds the next frame if the end of the previous one got lost', () => {
        const frames = parse([fanState(10, 20).subarray(0, 8), fanState(10, 20)]);
        assert.deepEqual(frames.map(({ valid }) => valid), [false, true]);
    });

    it('does not collect garbage forever', () => {
        const parser = new ProtocolParser();
        parser.write(Buffer.from([0x07, 0xF0, 0x00, 0x0C, 0x00]));
        for (let i = 0; i < 100; i++) parser.write(Buffer.alloc(100, 1));
        assert.ok(parser.buffer.length < 1000);
    });

    it('drops acknowledges on demand', () => {
        assert.equal(parse([sequences.ack], { passAcks: false }).length, 0);
    });
});

// Broken frames recorded at a real device. There is always one additional zero byte.
describe('additional zero byte', () => {
    const wire = (hex) => Buffer.from(hex.replace(/ /g, ''), 'hex');
    const single = (hex) => {
        const frames = parse([wire(hex)]);
        assert.equal(frames.length, 1);
        return frames[0];
    };
    const temperatures = (hex) => Object.values(values(single(hex)));

    it('in front of the command or the length', () => {
        assert.deepEqual(temperatures('07f0 000010 04 3f545342 e9 070f'), [11.5, 22, 21.5, 13]);
        assert.deepEqual(temperatures('07f0 0010 0004 3f545342 e9 070f'), [11.5, 22, 21.5, 13]);
    });

    it('in the data', () => {
        assert.deepEqual(temperatures('07f0 0010 04 4354005345 f0 070f'), [13.5, 22, 21.5, 14.5]);
        const levels = values(single('07f0 00ce 0e 1428370f2332282302014b46000000 3f 070f'));
        assert.deepEqual([levels.exhaustAway, levels.currentLevel, levels.supplyHigh], [20, 2, 70]);
    });

    it('behind the checksum', () => {
        assert.deepEqual(temperatures('07f0 0010 04 3d545341 e6 00 070f'), [10.5, 22, 21.5, 12.5]);
    });

    it('in the start sequence, the end sequence or an acknowledge', () => {
        const frames = parse([wire('0700f3 0700f0 0010 04 3f555342 ea 07000f 07f3 07f3')]);
        assert.deepEqual(frames.map(({ type, valid }) => [type, valid]), [['ACK', true], ['RES', true], ['ACK', true], ['ACK', true]]);
    });

    it('is not guessed if there are several possibilities', () => {
        assert.equal(single('07f0 00ce 0e 1428370f233228230002014b460000 3f 070f').error, 'Invalid frame length');
        // checksum is zero, too
        const data = [0, 1, 0, 0x100 - ((173 + 0x10 + 4 + 1) & 0xFF)];
        const frame = buildFrame([0x00, 0x10], [...data.slice(0, 1), ...data.slice(3), 1, 0]);
        assert.equal(frame.at(-3), 0);
        const broken = Buffer.concat([frame.subarray(0, 5), Buffer.from([0]), frame.subarray(5)]);
        assert.equal(parse([broken])[0].valid, false);
    });

    it('never leads to wrong values, wherever it occurs', () => {
        const samples = [
            [0x0C, [7, 15, 6, 0, 0, 7]],
            [0x10, [0x3F, 0x07, 0x53, 0x42]],
            [0xCE, [20, 40, 55, 15, 35, 50, 40, 35, 2, 1, 75, 70, 0, 0]],
            [0xE0, [0, 0, 1, 2, 3, 0, 1]]
        ];
        samples.forEach(([code, data]) => {
            const frame = buildFrame([0x00, code], data);
            const [expected] = parse([frame]);
            for (let i = 1; i < frame.length; i++) {
                const broken = Buffer.concat([frame.subarray(0, i), Buffer.from([0]), frame.subarray(i)]);
                const frames = parse([broken, sequences.ack]);
                assert.equal(frames.length, 2, broken.toString('hex'));
                if (frames[0].valid) assert.deepEqual(frames[0], expected, broken.toString('hex'));
                assert.equal(frames[1].type, 'ACK', broken.toString('hex'));
            }
        });
    });

    it('a lost end sequence does not swallow the following acknowledges', () => {
        const frames = parse([wire('07f0 0010 04 3f555342 ea 07f3 07f3')]);
        assert.deepEqual(frames.map(({ type }) => type), ['RES', 'ACK', 'ACK']);
    });
});

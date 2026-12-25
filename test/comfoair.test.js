'use strict';

const assert = require('assert').strict;
const { once } = require('events');
const { beforeEach, afterEach, describe, it } = require('node:test');
const { promisify } = require('util');
const { ACK, PATH, createDevice, response } = require('./helper/fakeDevice');
const Comfoair = require('..');

const FAN_STATE = response(0x0C, [35, 36, 5, 0, 5, 0]);
const TEMPERATURE_STATES = response(0x10, [60, 60, 60, 60]);

describe('Comfoair', () => {
    let device;
    let vent;

    beforeEach(async () => {
        device = createDevice();
        vent = new Comfoair({ port: PATH });
        await once(vent, 'open');
    });

    afterEach(() => promisify(vent.close.bind(vent))());

    const call = (name, ...args) => promisify(vent[name].bind(vent))(...args);

    it('offers a function for every command', () => {
        Comfoair.getAvailableCommands().forEach(({ name }) => assert.equal(typeof vent[name], 'function', name));
    });

    it('answers a reading command', async () => {
        device.answerWith(ACK, FAN_STATE);
        const { type, valid, payload } = await call('getFanState');
        assert.deepEqual([type, valid, payload.supplyAir], ['RES', true, { value: 35, label: 'Supply air', unit: '%' }]);
    });

    it('answers a writing command', async () => {
        device.answerWith(ACK);
        assert.deepEqual(await call('setLevel', 'low'), { type: 'ACK', valid: true });
    });

    it('keeps the order of the parameters of the setters', async () => {
        device.answerWith(ACK);
        await call('setVentilationLevel', 1, 2, 3, 4, 5, 6, 8, 9);
        await call('reset', true, false, false, true);
        await call('setComfortTemperature', 20);
        await call('runCommand', 'setLevel', { level: 'high' });
        assert.deepEqual(device.received.map((frame) => [...frame].slice(5, -3)), [
            [1, 2, 3, 5, 6, 8, 4, 9], [1, 0, 0, 1], [80], [4]
        ]);
    });

    it('passes settings as object', async () => {
        device.answerWith(ACK);
        const delays = {
            bathroomSwitchOnDelay: 1, bathroomSwitchOffDelay: 2, l1OffDelay: 3, boostVentilation: 4,
            filterInterval: 5, rfHighTimeShort: 6, rfHighTimeLong: 8, cookerHoodOffDelay: 9
        };
        assert.equal((await call('setDelays', delays)).type, 'ACK');
        const settings = {
            groundHeatExchangerLow: 8, groundHeatExchangerHigh: 23, groundHeatExchangerSpeedUp: 0, cookerHoodSpeedUp: 10, heaterTemperature: 18
        };
        assert.equal((await call('setHeaterSettings', settings)).type, 'ACK');
        await assert.rejects(call('setDelays', {}), /bathroomSwitchOnDelay/);
        assert.deepEqual(device.received.map((frame) => [...frame].slice(5, -3)), [[1, 2, 3, 4, 5, 6, 8, 9], [8, 23, 0, 10, 18]]);
    });

    it('returns the response of setRs232Mode', async () => {
        device.answerWith(ACK, response(0x9C, [3]));
        const { payload } = await call('setRs232Mode', 'pcMaster');
        assert.equal(payload.mode.value, 'pcMaster');
        assert.deepEqual([...device.received[0]].slice(3, 6), [0x9B, 1, 3]);
    });

    it('emits data and errors if there is no callback', async () => {
        device.answerWith(ACK, FAN_STATE);
        const data = once(vent, 'data');
        vent.getFanState();
        assert.equal((await data)[0].payload.supplyAir.value, 35);

        const error = new Promise((resolve) => vent.once('error', resolve));
        vent.setLevel('foo');
        assert.match((await error).message, /unknown level/);
    });

    it('survives invalid commands and parameters', async () => {
        await assert.rejects(call('setLevel', 'foo'), /unknown level: foo/);
        await assert.rejects(call('runCommand', 'setLevel', null), /level not set/);
        await assert.rejects(call('runCommand', 'foo', {}), /Command "foo" unknown/);
        assert.equal(device.received.length, 0);
        device.answerWith(ACK);
        await call('setLevel', 'low');
    });

    it('sends the next command after the previous one is answered', async () => {
        const first = call('getFanState');
        const second = call('getTemperatureStates');
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.equal(device.received.length, 1);
        device.answerWith(ACK, TEMPERATURE_STATES);
        device.send(FAN_STATE);
        assert.equal((await first).payload.description, 'Fan state');
        assert.equal((await second).payload.description, 'Temperature states');
    });

    it('times out and ignores the late answer', async () => {
        await assert.rejects(call('getFanState'), /timeout exceeded/);
        device.answerWith(FAN_STATE, ACK, TEMPERATURE_STATES);
        assert.equal((await call('getTemperatureStates')).payload.description, 'Temperature states');
    });

    it('passes invalid answers', async () => {
        const broken = Buffer.from(FAN_STATE);
        broken[5] = 1;
        device.answerWith(ACK, broken);
        assert.deepEqual(await call('getFanState'), { type: 'RES', valid: false, payload: {}, error: 'Checksum is invalid' });
        assert.equal(device.received.length, 2);
    });

    it('asks once again if the answer is damaged', async () => {
        const broken = Buffer.from(FAN_STATE);
        broken[5] = 1;
        const answers = [broken, FAN_STATE];
        device.answer = () => [ACK, answers.shift()];
        assert.equal((await call('getFanState')).valid, true);
        assert.equal(device.received.length, 2);
    });

    it('limits the size of the queue', async () => {
        const jobs = Array.from({ length: 31 }, () => call('getFanState').catch((err) => err.message));
        assert.match(await jobs[30], /Queue size of 30 exceeded/);
        device.answerWith(FAN_STATE);
        device.send(FAN_STATE);
        const results = await Promise.all(jobs.slice(0, 30));
        assert.ok(results.every(({ valid }) => valid));
    });

    it('goes on if a callback throws', async () => {
        device.answerWith(ACK, FAN_STATE);
        const uncaught = new Promise((resolve) => process.setUncaughtExceptionCaptureCallback(resolve));
        vent.getFanState(() => {
            throw new Error('user error');
        });
        assert.equal((await uncaught).message, 'user error');
        process.setUncaughtExceptionCaptureCallback(null);
        await call('getFanState');
    });

    it('answers pending commands when closing', async () => {
        const jobs = [call('getFanState'), call('getFaults')].map((job) => assert.rejects(job, /Connection closed/));
        vent.close();
        await Promise.all(jobs);
        await assert.rejects(call('getFanState'), /Connection closed/);
        assert.equal(device.openPorts, 0);
    });

    it('can be closed twice and opened again', async () => {
        const close = promisify(vent.close.bind(vent));
        await Promise.all([close().catch(() => {}), close().catch(() => {})]);
        await close();
        vent.open();
        await once(vent, 'open');
        vent.open();
        device.answerWith(ACK);
        await call('setLevel', 'low');
        assert.equal(device.openPorts, 1);
    });

    it('does not leave the port open if it is closed while opening', async () => {
        await promisify(vent.close.bind(vent))();
        vent.open();
        await promisify(vent.close.bind(vent))();
        assert.equal(device.openPorts, 0);
    });

    it('reports an unplugged adapter', async () => {
        const job = assert.rejects(call('getFanState'), /Connection closed/);
        await new Promise((resolve) => setTimeout(resolve, 20));
        const closed = once(vent, 'close');
        device.unplug();
        await Promise.all([job, closed]);
        await assert.rejects(call('getFanState'), /Connection closed/);
    });

    it('reports if the port can not be opened', async () => {
        const other = new Comfoair({ port: PATH });
        const error = new Promise((resolve) => other.once('error', resolve));
        assert.match((await error).message, /locked/);
        await promisify(other.close.bind(other))();
    });
});

describe('ComfoairStream', () => {
    let device;
    let stream;

    beforeEach(() => {
        device = createDevice();
        stream = new Comfoair.ComfoairStream({ port: PATH });
    });

    it('answers commands, also if they are written before the port is open', async () => {
        device.answerWith(ACK, FAN_STATE);
        const chunks = [];
        stream.on('data', (chunk) => chunks.push(chunk));
        stream.write({ name: 'getFanState', params: {} });
        await new Promise((resolve) => setTimeout(resolve, 50));
        assert.deepEqual(chunks.map(({ type }) => type), ['ACK', 'RES']);
        assert.deepEqual(Object.keys(chunks[1]), ['type', 'valid', 'payload']);
        const closed = once(stream, 'close');
        stream.close();
        await closed;
    });

    it('stays usable after an invalid command', async () => {
        await once(stream, 'open');
        const errors = [];
        stream.on('error', (err) => errors.push(err.message));
        const write = promisify(stream.write.bind(stream));
        await assert.rejects(write({ name: 'foo' }), /unknown/);
        await assert.rejects(write({ name: 'setLevel', params: {} }), /level not set/);
        await write({ name: 'setLevel', params: { level: 'low' } });
        assert.equal(errors.length, 2);
        assert.equal(device.received.length, 1);
        await promisify(stream.close.bind(stream))();
    });

    it('closes the port when it is destroyed', async () => {
        await once(stream, 'open');
        const closed = once(stream, 'close');
        stream.destroy();
        await closed;
        assert.equal(device.openPorts, 0);
    });
});

'use strict';

// Replaces the serial port by the mock of serialport and simulates a comfoair at the other end.
// Has to be required before the library.
const serialport = require('serialport');
const { buildFrame, sequences } = require('../../protocol');

const { SerialPortMock } = serialport;
const PATH = '/dev/fakeComfoair';

class FakeDevice {
    constructor() {
        this.received = [];
        this.answer = () => [];
        this.port = null;
        this.openPorts = 0;
        SerialPortMock.binding.createPort(PATH);
    }

    // answer to every request with the given chunks
    answerWith(...chunks) {
        this.answer = () => chunks;
    }

    send(chunk) {
        this.port.port.emitData(chunk);
    }

    // simulate an unplugged usb adapter
    unplug() {
        this.port._disconnected(new Error('unplugged'));
    }

    connect(port) {
        port.on('open', () => {
            this.port = port;
            this.openPorts++;
            const write = port.port.write.bind(port.port);
            port.port.write = async (data) => {
                await write(data);
                this.received.push(Buffer.from(data));
                for (const chunk of this.answer(data)) this.send(chunk);
            };
        });
        port.on('close', () => this.openPorts--);
    }
}

let device;

class FakeSerialPort extends SerialPortMock {
    constructor(options, cb) {
        super(options, cb);
        device.connect(this);
    }
}

require.cache[require.resolve('serialport')].exports = {
    ...serialport,
    SerialPort: FakeSerialPort
};

module.exports = {
    PATH,
    ACK: sequences.ack,
    response: (code, data) => buildFrame([0x00, code], data),
    createDevice() {
        SerialPortMock.binding.reset();
        device = new FakeDevice();
        return device;
    }
};

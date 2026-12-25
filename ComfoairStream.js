'use strict';

const { Duplex } = require('stream');
const { SerialPort } = require('serialport');
const ProtocolParser = require('./ProtocolParser');
const commands = require('./commands');

class ComfoairStream extends Duplex {
    constructor(options, cb) {
        super({
            objectMode: true,
            // 'close' reports the state of the serial port
            emitClose: false
        });

        this.port = new SerialPort({
            path: options.port,
            baudRate: options.baud || 9600
        }, cb);

        this.port.on('open', () => this.emit('open'));
        this.port.on('close', () => this.emit('close'));
        this.port.on('error', (err) => this.emit('error', err));

        const parser = new ProtocolParser({ passAcks: options.passAcks });
        parser.on('data', (chunk) => this.push(chunk));
        this.port.pipe(parser);
    }

    // true, if the port is open or about to be
    get isActive() {
        return this.port.isOpen || this.port.opening;
    }

    close(callback) {
        if (!this.port.opening) return this.port.close(callback);

        // the port can't be closed while opening, so wait for the result
        const onOpen = () => {
            this.port.removeListener('error', onError);
            this.port.close(callback);
        };
        const onError = (err) => {
            this.port.removeListener('open', onOpen);
            if (callback) callback(err);
        };
        this.port.once('open', onOpen);
        this.port.once('error', onError);
    }

    // An error in _write() would destroy the stream. An invalid command must not do that,
    // so it is rejected before.
    write(chunk, encoding, callback) {
        const cb = typeof encoding === 'function' ? encoding : callback;
        try {
            commands.encode(chunk.name, chunk.params);
        } catch (err) {
            process.nextTick(() => {
                if (cb) cb(err);
                this.emit('error', err);
            });
            return true;
        }
        return super.write(chunk, encoding, callback);
    }

    _read() {
        // chunks are pushed as they arrive
    }

    _write(chunk, encoding, callback) {
        this.port.write(commands.encode(chunk.name, chunk.params), callback);
    }

    _destroy(err, callback) {
        if (!this.isActive) return callback(err);
        this.close(() => callback(err));
    }
}

module.exports = ComfoairStream;

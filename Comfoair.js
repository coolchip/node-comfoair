'use strict';

const EventEmitter = require('events');
const { SerialPort } = require('serialport');
const ComfoairStream = require('./ComfoairStream');
const commands = require('./commands');

const COMMAND_TIMEOUT = 1000;
const TIMEOUT_CHECK_INTERVAL = 50;
const MAX_QUEUE_SIZE = 30;

const connectionClosed = () => new Error('Connection closed. Please open Connection first.');

class Comfoair extends EventEmitter {
    constructor(config) {
        super();
        this.config = config;
        this._queue = [];
        this._activeJob = null;
        this.open();
    }

    static getAvailableCommands() {
        return commands.list().map((command) => ({
            name: command.name,
            label: command.label,
            arg: command.arg.length ? [...command.arg] : undefined,
            response: command.description
                ? command.description.map(({ name, label }) => ({ name, label }))
                : undefined
        }));
    }

    // list the serial ports of this machine, resolves to an array of objects with at least a `path`
    static listPorts() {
        return SerialPort.list();
    }

    open() {
        if (this.comfoair && this.comfoair.isActive) return;

        // acknowledges are needed to confirm writing commands
        const stream = new ComfoairStream({ ...this.config, passAcks: true });
        this.comfoair = stream;

        stream.on('open', () => this.emit('open'));
        stream.on('error', (err) => {
            // closing cancels pending writes, that's no error
            if (stream !== this.comfoair || stream === this._closingStream) return;
            // opening failed
            if (!stream.isActive) this._connectionLost();
            this.emit('error', err);
        });
        stream.on('data', (chunk) => {
            if (this.comfoair === stream) this._handleData(chunk);
        });
        stream.on('close', () => {
            if (this.comfoair === stream) this._connectionLost();
            this.emit('close');
        });
    }

    close(cb) {
        const stream = this.comfoair;
        if (!stream) {
            if (cb) process.nextTick(cb);
            return;
        }
        this._closingStream = stream;
        stream.close(() => {
            if (this.comfoair === stream) this._connectionLost();
            if (cb) cb();
        });
    }

    // setVentilationLevel() takes the parameters in a different order than they are transmitted. So
    // the writing functions are listed here. The reading functions are generated at the end of the file.
    setLevel(level, cb) {
        return this._enqueue('setLevel', { level }, cb);
    }

    setComfortTemperature(temperature, cb) {
        return this._enqueue('setComfortTemperature', { temperature }, cb);
    }

    setVentilationLevel(exhaustAway, exhaustLow, exhaustMiddle, exhaustHigh, supplyAway, supplyLow, supplyMiddle, supplyHigh, cb) {
        return this._enqueue('setVentilationLevel', {
            exhaustAway,
            exhaustLow,
            exhaustMiddle,
            exhaustHigh,
            supplyAway,
            supplyLow,
            supplyMiddle,
            supplyHigh
        }, cb);
    }

    // the parameters are too many for a list, so pass an object like the one of runCommand()
    setDelays(delays, cb) {
        return this._enqueue('setDelays', delays, cb);
    }

    setHeaterSettings(settings, cb) {
        return this._enqueue('setHeaterSettings', settings, cb);
    }

    setRs232Mode(mode, cb) {
        return this._enqueue('setRs232Mode', { mode }, cb);
    }

    reset(resetFaults, resetSettings, runSelfTest, resetFilterTimer, cb) {
        return this._enqueue('reset', {
            resetFaults,
            resetSettings,
            runSelfTest,
            resetFilterTimer
        }, cb);
    }

    runCommand(commandName, params, cb) {
        return this._enqueue(commandName, params, cb);
    }

    _enqueue(name, params, cb) {
        const job = {
            name,
            params,
            hasCallback: typeof cb === 'function',
            finish: (err, data) => {
                if (typeof cb === 'function') return err ? cb(err) : cb(null, data);
                if (err) this.emit('error', err);
                else this.emit('data', data);
            }
        };

        if (!this.comfoair) return job.finish(connectionClosed());

        const command = commands.byName(name);
        if (!command) return job.finish(new Error(`Command "${name}" unknown.`));

        const queued = this._queue.length + (this._activeJob ? 1 : 0);
        if (queued >= MAX_QUEUE_SIZE) {
            return job.finish(new Error(`Queue size of ${MAX_QUEUE_SIZE} exceeded. Command "${name}" discarded.`));
        }

        // reject invalid parameters right now and not when it's their turn
        try {
            commands.encode(name, params);
        } catch (err) {
            return job.finish(err);
        }

        job.response = command.response;
        this._queue.push(job);
        this._next();
    }

    // the protocol allows only one command at a time
    _next() {
        if (this._activeJob || !this.comfoair || this._queue.length === 0) return;

        this._activeJob = this._queue.shift();
        this._send(this._activeJob);
    }

    _send(job) {
        // Not a single timer on purpose: with Node.js 26 received data is sometimes not
        // processed until the next event occurs.
        const deadline = Date.now() + COMMAND_TIMEOUT;
        clearInterval(job.timer);
        job.timer = setInterval(() => {
            if (Date.now() < deadline) return;
            this._finishJob(job, new Error(`Command "${job.name}" timeout exceeded.`));
        }, TIMEOUT_CHECK_INTERVAL);

        this.comfoair.write({ name: job.name, params: job.params }, (err) => {
            if (err) this._finishJob(job, new Error(`Comfoair error: ${err.message}`));
        });
    }

    _handleData(chunk) {
        const job = this._activeJob;
        if (!job) return;

        if (job.response) {
            // reading command: skip acknowledges and answers to other requests, e.g. late ones
            if (chunk.type === 'ACK') return;
            if (chunk.valid && !commands.isSameCode(chunk.responseCode, job.response)) return;
            // the answer got damaged on the line, ask once again
            if (!chunk.valid && !job.isRepeated) {
                job.isRepeated = true;
                this._send(job);
                return;
            }
        } else if (chunk.type !== 'ACK') {
            return;
        }
        this._finishJob(job, null, chunk);
    }

    _finishJob(job, err, data) {
        if (this._activeJob !== job) return;
        clearInterval(job.timer);
        this._activeJob = null;
        // leave the event handlers of the stream first, so an error in the callback can't block it
        process.nextTick(job.finish, err, data);
        process.nextTick(() => this._next());
    }

    _connectionLost() {
        this.comfoair = null;
        const jobs = this._activeJob ? [this._activeJob, ...this._queue] : this._queue;
        if (this._activeJob) clearInterval(this._activeJob.timer);
        this._activeJob = null;
        this._queue = [];
        jobs.filter((job) => job.hasCallback).forEach((job) => job.finish(connectionClosed()));
    }
}

// add a function for each reading command, e.g. getTemperatures(cb)
commands.list().filter((command) => command.arg.length === 0).forEach(({ name }) => {
    Object.defineProperty(Comfoair.prototype, name, {
        value(cb) {
            return this._enqueue(name, {}, cb);
        },
        configurable: true,
        writable: true
    });
});

module.exports = Comfoair;

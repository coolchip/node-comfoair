'use strict';

const { Transform } = require('stream');
const commands = require('./commands');
const { ESCAPE, sequences, checksum } = require('./protocol');

// longer than any possible frame with 255 doubled data bytes
const MAX_FRAME_LENGTH = 600;

const INCOMPLETE = Symbol('incomplete');

const invalid = (error) => ({ type: 'RES', valid: false, payload: {}, error });

// Read the two bytes of a special sequence or of a doubled 0x07. Another byte than 0x07 never follows
// to 0x07, so a zero byte in between is a disturbance and can be skipped.
const readEscape = (buffer, position) => {
    const skip = buffer[position + 1] === 0 ? 1 : 0;
    return { code: buffer[position + 1 + skip], size: 2 + skip };
};

// Remove one additional zero byte. Returns undefined, if it is not clear which one to remove.
const removeZero = (data) => {
    const first = data.indexOf(0);
    const last = data.lastIndexOf(0);
    if (first === -1 || data.slice(first, last).some((byte) => byte !== 0)) return undefined;
    return data.toSpliced(first, 1);
};

// parse the byte stream coming from comfoair
//
// Some serial lines deliver a single additional zero byte from time to time, at any position of a frame.
// It doesn't change the checksum. The parser skips it, as long as it is clear which byte is the additional one.
class ProtocolParser extends Transform {
    constructor(config = {}) {
        super({
            objectMode: true
        });
        this.passAcks = config.passAcks !== false;
        this.buffer = Buffer.alloc(0);
    }

    // convert the data section of a response to an object
    parseData(data, response) {
        const command = commands.byResponse(response);
        if (!command) return {};

        const payload = { description: command.label };
        let position = 0;
        for (const { name, label, unit, length, reader } of command.description) {
            payload[name] = {
                value: reader(data.subarray(position, position + length)),
                label
            };
            if (unit) payload[name].unit = unit;
            position += length;
        }
        return payload;
    }

    // Read `length` data bytes, checksum and end sequence. Returns the position behind it (end) and
    // the unescaped data or an error.
    readBody(buffer, start, length) {
        const data = [];
        let position = start;
        while (data.length < length) {
            if (position >= buffer.length) return INCOMPLETE;
            if (buffer[position] !== ESCAPE) {
                data.push(buffer[position]);
                position += 1;
                continue;
            }
            const { code, size } = readEscape(buffer, position);
            if (code === undefined) return INCOMPLETE;
            // not a doubled 0x07, so the frame is over before all data is read
            if (code !== ESCAPE) return { error: true, position };
            data.push(ESCAPE);
            position += size;
        }

        const receivedChecksum = buffer[position];
        position += 1;
        const hasZero = buffer[position] === 0;
        if (hasZero) position += 1;
        if (position >= buffer.length) return INCOMPLETE;
        if (buffer[position] !== ESCAPE) return { error: true, position: position - 1 };

        let { code, size } = readEscape(buffer, position);
        if (receivedChecksum === ESCAPE && code === ESCAPE) {
            // accept a doubled checksum, too
            position += 1;
            ({ code, size } = readEscape(buffer, position));
        }
        if (code === undefined) return INCOMPLETE;
        if (code !== sequences.end[1]) return { error: true, position };

        // in this case the zero byte could also belong to the data
        const isAmbiguous = hasZero && receivedChecksum === 0 && !removeZero([...data, 0]);
        return { error: isAmbiguous, data, receivedChecksum, end: position + size, position };
    }

    // Read one frame from the beginning of the buffer. Returns the parsed frame and its size
    // or INCOMPLETE, if more data is needed.
    readFrame(buffer) {
        // there is no command 0x00 0x00 and no response without data
        let position = readEscape(buffer, 0).size;
        if (buffer[position] === 0 && buffer[position + 1] === 0) position += 1;
        const response = Buffer.from(buffer.subarray(position, position + 2));
        position += 2;
        if (buffer[position] === 0) position += 1;
        const length = buffer[position];
        position += 1;
        if (position > buffer.length) return INCOMPLETE;
        if (length === 0) return this.skipFrame(buffer, position, 'Frame length is null');

        let body = this.readBody(buffer, position, length);
        if (body.error) {
            // try again with an additional byte
            const longBody = this.readBody(buffer, position, length + 1);
            if (longBody === INCOMPLETE) return INCOMPLETE;
            const data = !longBody.error && removeZero(longBody.data);
            if (!data) return this.skipFrame(buffer, body.position, 'Invalid frame length');
            body = { ...longBody, data };
        }
        if (body === INCOMPLETE) return INCOMPLETE;

        const size = body.end;
        if (checksum([...response, length, ...body.data]) !== body.receivedChecksum) {
            return { size, frame: invalid('Checksum is invalid') };
        }

        try {
            const frame = { type: 'RES', valid: true, payload: this.parseData(Buffer.from(body.data), response) };
            // only for internal use, so keep it out of the visible properties
            Object.defineProperty(frame, 'responseCode', { value: response });
            return { size, frame };
        } catch (e) {
            return { size, frame: invalid(`Error while parsing: ${e.message}`) };
        }
    }

    // Skip a broken frame: up to its end sequence or up to the start of the next message
    skipFrame(buffer, start, error) {
        for (let position = start; position < buffer.length; position++) {
            if (buffer[position] !== ESCAPE) continue;
            const { code, size } = readEscape(buffer, position);
            if (code === sequences.end[1]) return { size: position + size, frame: invalid(error) };
            if (code === sequences.start[1] || code === sequences.ack[1]) return { size: position, frame: invalid(error) };
        }
        return INCOMPLETE;
    }

    _transform(chunk, encoding, callback) {
        let buffer = Buffer.concat([this.buffer, chunk]);

        while (buffer.length > 0) {
            // remove unknown bytes until something starts
            if (buffer[0] !== ESCAPE) {
                buffer = buffer.subarray(1);
                continue;
            }
            const { code, size } = readEscape(buffer, 0);
            if (code === undefined) break;

            if (code === sequences.ack[1]) {
                if (this.passAcks) this.push({ type: 'ACK', valid: true });
                buffer = buffer.subarray(size);
            } else if (code === sequences.start[1]) {
                const result = this.readFrame(buffer);
                if (result !== INCOMPLETE) {
                    this.push(result.frame);
                    buffer = buffer.subarray(result.size);
                } else if (buffer.length > MAX_FRAME_LENGTH) {
                    // this will never become a valid frame -> look for the next one
                    buffer = buffer.subarray(size);
                } else {
                    // wait for more data
                    break;
                }
            } else {
                buffer = buffer.subarray(1);
            }
        }
        this.buffer = buffer;
        callback();
    }
}

module.exports = ProtocolParser;

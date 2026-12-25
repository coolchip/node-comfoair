'use strict';

// Special sequences are introduced by 0x07. A 0x07 inside of the data section is doubled.
const ESCAPE = 0x07;

const sequences = {
    start: Buffer.from([ESCAPE, 0xF0]),
    end: Buffer.from([ESCAPE, 0x0F]),
    ack: Buffer.from([ESCAPE, 0xF3])
};

// least significant byte of the sum over command, data length and (unescaped) data, start value is 173
const checksum = (bytes) => {
    let sum = 173;
    for (const byte of bytes) sum += byte;
    return sum & 0xFF;
};

// build a frame, ready to send to comfoair
const buildFrame = (command, data) => {
    const escapedData = data.flatMap((byte) => (byte === ESCAPE ? [ESCAPE, ESCAPE] : [byte]));
    return Buffer.from([
        ...sequences.start,
        ...command,
        data.length,
        ...escapedData,
        checksum([...command, data.length, ...data]),
        ...sequences.end
    ]);
};

module.exports = { ESCAPE, sequences, checksum, buildFrame };

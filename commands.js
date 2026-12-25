'use strict';

const { buildFrame } = require('./protocol');

const reader = {
    uint8(data) {
        return data.readUInt8(0);
    },
    uint16(data) {
        return data.readUInt16BE(0);
    },
    uint24(data) {
        return data.readUIntBE(0, 3);
    },
    bool(data) {
        return data.readUInt8(0) !== 0;
    },
    text(data) {
        return data.toString('ascii');
    },
    temperature(data) {
        return data.readUInt8(0) / 2 - 20;
    },
    rotation(data) {
        const value = data.readUInt16BE(0);
        // fan stands still
        if (value === 0) return 0;
        return Math.round(1875000 / value);
    },
    sensorsConnected(data) {
        const field = data.readUInt8(0);
        return {
            'outside air': Boolean(field & 0x01),
            'supply air': Boolean(field & 0x02),
            'outgoing air': Boolean(field & 0x04),
            // misspelled, only kept for compatibility
            'outgoning air': Boolean(field & 0x04),
            'exhaust air': Boolean(field & 0x08),
            'ground heat exchanger': Boolean(field & 0x10),
            'preheater': Boolean(field & 0x20),
            'cooker hood': Boolean(field & 0x40)
        };
    },
    bypass(data) {
        const value = data.readUInt8(0);
        return value === 0xFF ? undefined : value;
    },
    preheat(data) {
        const value = data.readUInt8(0);
        return ['Closed', 'Open', 'Unknown'][value] ?? value;
    },
    summerMode(data) {
        const mode = data.readUInt16BE(0);
        return ['No (winter)', 'summer'][mode] ?? mode;
    },
    // object with a boolean for each bit, beginning with the lowest one, names can be left out
    flags(...names) {
        return (data) => {
            const field = data.readUIntLE(0, data.length);
            return Object.fromEntries(names
                .map((name, bit) => [name, Boolean(field & (1 << bit))])
                .filter(([name]) => name));
        };
    },
    // text for each known value, unknown ones are returned as number
    choice(texts) {
        return (data) => {
            const value = data.readUInt8(0);
            return texts[value] ?? value;
        };
    },
    // major version in the upper and minor version in the lower four bits
    version(data) {
        const value = data.readUInt8(0);
        return `${value >> 4}.${value & 0x0F}`;
    },
    // 0..240 = 0..2880 minutes
    enthalpyTimer(data) {
        return data.readUInt8(0) * 12;
    },
    // The fault bytes of the 0x00 0xDA response are bitmasks (see protocol description):
    //   error A:      0x01 = A1 ... 0x80 = A8
    //   error A high: 0x01 = A9 ... 0x40 = A15, 0x80 = A0
    //   error E:      0x01 = E1 ... 0x80 = E8
    //   error EA:     0x01 = EA1 ... 0x80 = EA8
    // For compatibility error A is returned as text, with 'A0' for "no error". If there is more than
    // one error, it is the one with the highest number. The other bytes are returned undecoded.
    errorA(data) {
        return `A${32 - Math.clz32(data.readUInt8(0))}`;
    }
};

const toNumber = (value, name) => {
    const isNumeric = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
    const number = isNumeric ? Number(value) : NaN;
    if (!Number.isFinite(number)) throw new Error(`invalid value for ${name}: ${value}`);
    return number;
};

const MIN_COMFORT_TEMPERATURE = 10;
const MAX_COMFORT_TEMPERATURE = 30;

const rs232Modes = {
    end: 0x00,
    pcOnly: 0x01,
    pcMaster: 0x03,
    pcLog: 0x04
};

const levels = {
    auto: 0x00,
    away: 0x01,
    0: 0x01,
    low: 0x02,
    1: 0x02,
    middle: 0x03,
    2: 0x03,
    high: 0x04,
    3: 0x04
};

// a writer converts a parameter to a byte or throws an error, if it is invalid
const writer = {
    levelValue(value, name) {
        return Math.trunc(Math.min(Math.max(toNumber(value, name), 0), 100));
    },
    temperature(value, name) {
        const temperature = toNumber(value, name);
        // Up to version 1.x temperatures given as text were set 20 degrees too low. Some flows may
        // compensate this by sending '39.00' for 19 degrees, this must not heat up the house.
        if (temperature < MIN_COMFORT_TEMPERATURE || temperature > MAX_COMFORT_TEMPERATURE) {
            throw new Error(`${name} has to be between ${MIN_COMFORT_TEMPERATURE} and ${MAX_COMFORT_TEMPERATURE} °C: ${value}`);
        }
        return Math.trunc((temperature + 20) * 2);
    },
    byte(value, name) {
        const number = toNumber(value, name);
        if (!Number.isInteger(number) || number < 0 || number > 255) {
            throw new Error(`${name} has to be an integer between 0 and 255: ${value}`);
        }
        return number;
    },
    percent(value, name) {
        const number = toNumber(value, name);
        if (number < 0 || number > 100) throw new Error(`${name} has to be between 0 and 100 %: ${value}`);
        return Math.trunc(number);
    },
    // unlike the other temperatures these ones are transmitted as plain degrees
    heaterTemperature(value, name) {
        const temperature = toNumber(value, name);
        if (!Number.isInteger(temperature) || temperature < 0 || temperature > 50) {
            throw new Error(`${name} has to be an integer between 0 and 50 °C: ${value}`);
        }
        return temperature;
    },
    rs232Mode(mode) {
        if (mode == null) throw new Error('mode not set');
        if (Object.hasOwn(rs232Modes, mode)) return rs232Modes[mode];
        const match = Object.values(rs232Modes).find((value) => String(value) === String(mode));
        if (match === undefined) throw new Error(`unknown mode: ${mode}`);
        return match;
    },
    bool(value, name) {
        if ([undefined, null, false, 0, '', '0', 'false'].includes(value)) return 0x00;
        if ([true, 1, '1', 'true'].includes(value)) return 0x01;
        throw new Error(`invalid value for ${name}: ${value}`);
    },
    levelEnum(level) {
        if (level == null) throw new Error('level not set');
        if (!Object.hasOwn(levels, level)) throw new Error(`unknown level: ${level}`);
        return levels[level];
    }
};

const commands = [
    // ****************
    // READING COMMANDS
    // ****************
    {
        name: 'getBootloaderVersion',
        label: 'Bootloader version',
        command: [0x00, 0x67],
        arg: [],
        response: [0x00, 0x68],
        description: [{
            length: 1,
            reader: reader.uint8,
            name: 'major',
            label: 'Version Major'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'minor',
            label: 'Version Minor'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'beta',
            label: 'Beta'
        }, {
            length: 10,
            reader: reader.text,
            name: 'deviceName',
            label: 'Device name'
        }]
    },
    {
        name: 'getFirmwareVersion',
        label: 'Firmware version',
        command: [0x00, 0x69],
        arg: [],
        response: [0x00, 0x6A],
        description: [{
            length: 1,
            reader: reader.uint8,
            name: 'major',
            label: 'Version Major'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'minor',
            label: 'Version Minor'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'beta',
            label: 'Beta'
        }, {
            length: 10,
            reader: reader.text,
            name: 'deviceName',
            label: 'Device name'
        }]
    },
    {
        name: 'getFlapState',
        label: 'Flap state',
        command: [0x00, 0x0D],
        arg: [],
        response: [0x00, 0x0E],
        description: [{
            length: 1,
            reader: reader.bypass,
            name: 'bypass',
            label: 'Bypass',
            unit: '%'
        }, {
            length: 1,
            reader: reader.preheat,
            name: 'preheat',
            label: 'Preheat'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'bypassMotorCurrent',
            label: 'Bypass Motor Current'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'preheatMotorCurrent',
            label: 'Preheat Motor Current'
        }]
    },
    {
        name: 'getFanState',
        label: 'Fan state',
        command: [0x00, 0x0B],
        arg: [],
        response: [0x00, 0x0C],
        description: [{
            length: 1,
            reader: reader.uint8,
            name: 'supplyAir',
            label: 'Supply air',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'outgoingAir',
            label: 'Outgoing air',
            unit: '%'
        }, {
            length: 2,
            reader: reader.rotation,
            name: 'rotationsSupply',
            label: 'Rotations supply',
            unit: 'rpm'
        }, {
            length: 2,
            reader: reader.rotation,
            name: 'rotationsOutgoing',
            label: 'Rotations outgoing',
            unit: 'rpm'
        }]
    },

    {
        name: 'getBypassControllerState',
        label: 'Bypass controller state',
        command: [0x00, 0xDF],
        arg: [],
        response: [0x00, 0xE0],
        description: [{
            length: 2,
            reader: reader.uint16,
            name: 'ignore',
            label: 'ignore'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'bypassCoefficient',
            label: 'Bypass coefficient'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'bypassLevel',
            label: 'Bypass level'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'bypassAdjustment',
            label: 'Bypass adjustment'
        }, {
            length: 2,
            reader: reader.summerMode,
            name: 'summerMode',
            label: 'Summer mode'
        }]
    },
    {
        name: 'getOperatingHours',
        label: 'Operating hours',
        command: [0x00, 0xDD],
        arg: [],
        response: [0x00, 0xDE],
        description: [{
            length: 3,
            reader: reader.uint24,
            name: 'away',
            label: 'away',
            unit: 'h'
        }, {
            length: 3,
            reader: reader.uint24,
            name: 'low',
            label: 'low',
            unit: 'h'
        }, {
            length: 3,
            reader: reader.uint24,
            name: 'middle',
            label: 'middle',
            unit: 'h'
        }, {
            length: 2,
            reader: reader.uint16,
            name: 'frostProtection',
            label: 'frost protection',
            unit: 'h'
        }, {
            length: 2,
            reader: reader.uint16,
            name: 'preHeating',
            label: 'preheating',
            unit: 'h'
        }, {
            length: 2,
            reader: reader.uint16,
            name: 'bypassOpen',
            label: 'bypass open',
            unit: 'h'
        }, {
            length: 2,
            reader: reader.uint16,
            name: 'filter',
            label: 'filter',
            unit: 'h'
        }, {
            length: 3,
            reader: reader.uint24,
            name: 'high',
            label: 'high',
            unit: 'h'
        }]
    },
    {
        name: 'getVentilationLevel',
        label: 'Get ventilation levels',
        command: [0x00, 0xCD],
        arg: [],
        response: [0x00, 0xCE],
        description: [{
            length: 1,
            reader: reader.uint8,
            name: 'exhaustAway',
            label: 'Exhaust fan level away',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'exhaustLow',
            label: 'Exhaust fan level low',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'exhaustMiddle',
            label: 'Exhaust fan level middle',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'supplyAway',
            label: 'Supply fan level away',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'supplyLow',
            label: 'Supply fan level low',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'supplyMiddle',
            label: 'Supply fan level middle',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'exhaustCurrent',
            label: 'Current exhaust fan level',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'supplyCurrent',
            label: 'Current supply fan level',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'currentLevel',
            label: 'Current ventilation level'
        }, {
            length: 1,
            reader: reader.bool,
            name: 'supplyFanRunning',
            label: 'Supply fan is running'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'exhaustHigh',
            label: 'Exhaust fan level high',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'supplyHigh',
            label: 'Supply fan level high',
            unit: '%'
        }]
    },
    {
        name: 'getTemperatures',
        label: 'Temperatures',
        command: [0x00, 0xD1],
        arg: [],
        response: [0x00, 0xD2],
        description: [{
            length: 1,
            reader: reader.temperature,
            name: 'comfort',
            label: 'comfort',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.temperature,
            name: 'outsideAir',
            label: 'outside air',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.temperature,
            name: 'supplyAir',
            label: 'supply air',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.temperature,
            name: 'outgoingAir',
            label: 'outgoing air',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.temperature,
            name: 'exhaustAir',
            label: 'exhaust air',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.sensorsConnected,
            name: 'sensorConnected',
            label: 'sensor connected'
        }, {
            length: 1,
            reader: reader.temperature,
            name: 'groundHeatExchanger',
            label: 'ground heat exchanger',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.temperature,
            name: 'preheating',
            label: 'preheating',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.temperature,
            name: 'cookerHood',
            label: 'cooker hood',
            unit: '°C'
        }]
    },
    {
        name: 'getTemperatureStates',
        label: 'Temperature states',
        command: [0x00, 0x0F],
        arg: [],
        response: [0x00, 0x10],
        description: [{
            length: 1,
            reader: reader.temperature,
            name: 'outsideAir',
            label: 'outside air',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.temperature,
            name: 'supplyAir',
            label: 'supply air',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.temperature,
            name: 'outgoingAir',
            label: 'outgoing air',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.temperature,
            name: 'exhaustAir',
            label: 'exhaust air',
            unit: '°C'
        }]
    },
    {
        name: 'getFaults',
        label: 'Operating faults',
        command: [0x00, 0xD9],
        arg: [],
        response: [0x00, 0xDA],
        description: [{
            length: 1,
            reader: reader.errorA,
            name: 'currentErrorA',
            label: 'current error A'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'currentErrorE',
            label: 'current error E'
        }, {
            length: 1,
            reader: reader.errorA,
            name: 'lastErrorA',
            label: 'last error A'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'lastErrorE',
            label: 'last error E'
        }, {
            length: 1,
            reader: reader.errorA,
            name: 'penultimateErrorA',
            label: 'penultimate error A'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'penultimateErrorE',
            label: 'penultimate error E'
        }, {
            length: 1,
            reader: reader.errorA,
            name: 'antepenultimateErrorA',
            label: 'antepenultimate error A'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'antepenultimateErrorE',
            label: 'antepenultimate error E'
        }, {
            length: 1,
            reader: reader.bool,
            name: 'replaceFilter',
            label: 'replace filter'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'currentErrorEA',
            label: 'current error EA'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'lastErrorEA',
            label: 'last error EA'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'penultimateErrorEA',
            label: 'penultimate error EA'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'antepenultimateErrorEA',
            label: 'antepenultimate error EA'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'currentErrorAHigh',
            label: 'current error A high'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'lastErrorAHigh',
            label: 'last error A high'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'penultimateErrorAHigh',
            label: 'penultimate error A high'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'antepenultimateErrorAHigh',
            label: 'antepenultimate error A high'
        }]
    },
    {
        name: 'getConnectorBoardVersion',
        label: 'Connector board version',
        command: [0x00, 0xA1],
        arg: [],
        response: [0x00, 0xA2],
        description: [{
            length: 1,
            reader: reader.uint8,
            name: 'major',
            label: 'Version Major'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'minor',
            label: 'Version Minor'
        }, {
            length: 10,
            reader: reader.text,
            name: 'deviceName',
            label: 'Device name'
        }, {
            length: 1,
            reader: reader.version,
            name: 'versionCcEase',
            label: 'Version CC-Ease'
        }, {
            length: 1,
            reader: reader.version,
            name: 'versionCcLuxe',
            label: 'Version CC-Luxe'
        }]
    },
    {
        name: 'getInputs',
        label: 'Inputs',
        command: [0x00, 0x03],
        arg: [],
        response: [0x00, 0x04],
        description: [{
            length: 1,
            reader: reader.flags('L1', 'L2'),
            name: 'levelSwitch',
            label: 'level switch'
        }, {
            length: 1,
            reader: reader.flags('bathroom', 'cooker hood', 'external filter', 'heat recovery', 'bathroom 2'),
            name: 'switches',
            label: 'switches'
        }]
    },
    {
        name: 'getSensorData',
        label: 'Sensor data',
        command: [0x00, 0x97],
        arg: [],
        response: [0x00, 0x98],
        description: [{
            length: 1,
            reader: reader.temperature,
            name: 'enthalpyTemperature',
            label: 'enthalpy sensor temperature',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'enthalpyHumidity',
            label: 'enthalpy sensor humidity',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog1',
            label: 'analog 1',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog2',
            label: 'analog 2',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'enthalpyCoefficient',
            label: 'enthalpy coefficient',
            unit: '%'
        }, {
            length: 1,
            reader: reader.enthalpyTimer,
            name: 'enthalpyTimer',
            label: 'enthalpy timer',
            unit: 'min'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'ignore',
            label: 'ignore'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog1SupplyDesired',
            label: 'analog 1 supply desired',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog1ExhaustDesired',
            label: 'analog 1 exhaust desired',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog2SupplyDesired',
            label: 'analog 2 supply desired',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog2ExhaustDesired',
            label: 'analog 2 exhaust desired',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog3',
            label: 'analog 3',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog4',
            label: 'analog 4',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog3SupplyDesired',
            label: 'analog 3 supply desired',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog3ExhaustDesired',
            label: 'analog 3 exhaust desired',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog4SupplyDesired',
            label: 'analog 4 supply desired',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'analog4ExhaustDesired',
            label: 'analog 4 exhaust desired',
            unit: '%'
        }]
    },
    {
        name: 'getDelays',
        label: 'Delays',
        command: [0x00, 0xC9],
        arg: [],
        response: [0x00, 0xCA],
        description: [{
            length: 1,
            reader: reader.uint8,
            name: 'bathroomSwitchOnDelay',
            label: 'bathroom switch on delay',
            unit: 'min'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'bathroomSwitchOffDelay',
            label: 'bathroom switch off delay',
            unit: 'min'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'l1OffDelay',
            label: 'L1 off delay',
            unit: 'min'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'boostVentilation',
            label: 'boost ventilation',
            unit: 'min'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'filterInterval',
            label: 'filter interval',
            unit: 'weeks'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'rfHighTimeShort',
            label: 'RF high time short',
            unit: 'min'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'rfHighTimeLong',
            label: 'RF high time long',
            unit: 'min'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'cookerHoodOffDelay',
            label: 'cooker hood off delay',
            unit: 'min'
        }]
    },
    {
        name: 'getStatus',
        label: 'Status',
        command: [0x00, 0xD5],
        arg: [],
        response: [0x00, 0xD6],
        description: [{
            length: 1,
            reader: reader.bool,
            name: 'preheaterPresent',
            label: 'preheater present'
        }, {
            length: 1,
            reader: reader.bool,
            name: 'bypassPresent',
            label: 'bypass present'
        }, {
            length: 1,
            reader: reader.choice({ 1: 'left', 2: 'right' }),
            name: 'type',
            label: 'type'
        }, {
            length: 1,
            reader: reader.choice({ 1: 'large', 2: 'small' }),
            name: 'size',
            label: 'size'
        }, {
            length: 1,
            reader: reader.flags('fireplace', 'cooker hood', 'heater', undefined, undefined, undefined, 'heater PWM mode'),
            name: 'options',
            label: 'options'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'ignore',
            label: 'ignore'
        }, {
            length: 3,
            reader: reader.flags(
                'P10', 'P11', 'P12', 'P13', 'P14', 'P15', 'P16', 'P17',
                'P18', 'P19', undefined, undefined, undefined, undefined, undefined, undefined,
                'P90', 'P91', 'P92', 'P93', 'P94', 'P95', 'P96'
            ),
            name: 'activeMenus',
            label: 'active menus'
        }, {
            length: 1,
            reader: reader.choice(['absent', 'present', 'without sensor']),
            name: 'enthalpy',
            label: 'enthalpy sensor'
        }, {
            length: 1,
            reader: reader.choice(['absent', 'controlled', 'uncontrolled']),
            name: 'groundHeatExchanger',
            label: 'ground heat exchanger'
        }]
    },
    {
        name: 'getPreheaterState',
        label: 'Preheater state',
        command: [0x00, 0xE1],
        arg: [],
        response: [0x00, 0xE2],
        description: [{
            length: 1,
            reader: reader.preheat,
            name: 'preheat',
            label: 'Preheat'
        }, {
            length: 1,
            reader: reader.bool,
            name: 'frostProtection',
            label: 'frost protection is active'
        }, {
            length: 1,
            reader: reader.bool,
            name: 'preheating',
            label: 'preheating is active'
        }, {
            length: 2,
            reader: reader.uint16,
            name: 'frostMinutes',
            label: 'frost minutes',
            unit: 'min'
        }, {
            length: 1,
            reader: reader.choice({ 1: 'extra safe', 4: 'safe' }),
            name: 'frostSafety',
            label: 'frost safety'
        }]
    },
    {
        name: 'getHeaterSettings',
        label: 'Heater settings',
        command: [0x00, 0xEB],
        arg: [],
        response: [0x00, 0xEC],
        description: [{
            length: 1,
            reader: reader.uint8,
            name: 'groundHeatExchangerLow',
            label: 'ground heat exchanger low',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'groundHeatExchangerHigh',
            label: 'ground heat exchanger high',
            unit: '°C'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'groundHeatExchangerSpeedUp',
            label: 'ground heat exchanger speed up',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'cookerHoodSpeedUp',
            label: 'cooker hood speed up',
            unit: '%'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'heaterPower',
            label: 'heater power'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'heaterPowerI',
            label: 'heater power I parameter'
        }, {
            length: 1,
            reader: reader.uint8,
            name: 'heaterTemperature',
            label: 'heater desired temperature',
            unit: '°C'
        }]
    },
    // ****************
    // WRITING COMMANDS
    // ****************
    {
        name: 'setLevel',
        label: 'Set level',
        command: [0x00, 0x99],
        arg: [{
            writer: writer.levelEnum,
            name: 'level',
            label: 'level'
        }]
    },
    {
        name: 'setComfortTemperature',
        label: 'Set comfort temperature',
        command: [0x00, 0xD3],
        arg: [{
            writer: writer.temperature,
            name: 'temperature',
            label: 'comfort temperature'
        }]
    },
    {
        name: 'setVentilationLevel',
        label: 'Set ventilation level',
        command: [0x00, 0xCF],
        arg: [{
            writer: writer.levelValue,
            name: 'exhaustAway',
            label: 'exhaust away',
            unit: '%'
        }, {
            writer: writer.levelValue,
            name: 'exhaustLow',
            label: 'exhaust low',
            unit: '%'
        }, {
            writer: writer.levelValue,
            name: 'exhaustMiddle',
            label: 'exhaust middle',
            unit: '%'
        }, {
            writer: writer.levelValue,
            name: 'supplyAway',
            label: 'supply away',
            unit: '%'
        }, {
            writer: writer.levelValue,
            name: 'supplyLow',
            label: 'supply low',
            unit: '%'
        }, {
            writer: writer.levelValue,
            name: 'supplyMiddle',
            label: 'supply middle',
            unit: '%'
        }, {
            writer: writer.levelValue,
            name: 'exhaustHigh',
            label: 'exhaust high',
            unit: '%'
        }, {
            writer: writer.levelValue,
            name: 'supplyHigh',
            label: 'supply high',
            unit: '%'
        }]
    },
    {
        name: 'reset',
        label: 'Reset and self test',
        command: [0x00, 0xDB],
        arg: [{
            writer: writer.bool,
            name: 'resetFaults',
            label: 'reset faults'
        }, {
            writer: writer.bool,
            name: 'resetSettings',
            label: 'reset settings'
        }, {
            writer: writer.bool,
            name: 'runSelfTest',
            label: 'run self test'
        }, {
            writer: writer.bool,
            name: 'resetFilterTimer',
            label: 'reset filter operating hours'
        }]
    },
    {
        name: 'setDelays',
        label: 'Set delays',
        command: [0x00, 0xCB],
        arg: [{
            writer: writer.byte,
            name: 'bathroomSwitchOnDelay',
            label: 'bathroom switch on delay',
            unit: 'min'
        }, {
            writer: writer.byte,
            name: 'bathroomSwitchOffDelay',
            label: 'bathroom switch off delay',
            unit: 'min'
        }, {
            writer: writer.byte,
            name: 'l1OffDelay',
            label: 'L1 off delay',
            unit: 'min'
        }, {
            writer: writer.byte,
            name: 'boostVentilation',
            label: 'boost ventilation',
            unit: 'min'
        }, {
            writer: writer.byte,
            name: 'filterInterval',
            label: 'filter interval',
            unit: 'weeks'
        }, {
            writer: writer.byte,
            name: 'rfHighTimeShort',
            label: 'RF high time short',
            unit: 'min'
        }, {
            writer: writer.byte,
            name: 'rfHighTimeLong',
            label: 'RF high time long',
            unit: 'min'
        }, {
            writer: writer.byte,
            name: 'cookerHoodOffDelay',
            label: 'cooker hood off delay',
            unit: 'min'
        }]
    },
    {
        name: 'setHeaterSettings',
        label: 'Set heater settings',
        command: [0x00, 0xED],
        arg: [{
            writer: writer.heaterTemperature,
            name: 'groundHeatExchangerLow',
            label: 'ground heat exchanger low',
            unit: '°C'
        }, {
            writer: writer.heaterTemperature,
            name: 'groundHeatExchangerHigh',
            label: 'ground heat exchanger high',
            unit: '°C'
        }, {
            writer: writer.percent,
            name: 'groundHeatExchangerSpeedUp',
            label: 'ground heat exchanger speed up',
            unit: '%'
        }, {
            writer: writer.percent,
            name: 'cookerHoodSpeedUp',
            label: 'cooker hood speed up',
            unit: '%'
        }, {
            writer: writer.heaterTemperature,
            name: 'heaterTemperature',
            label: 'heater desired temperature',
            unit: '°C'
        }]
    },
    // this one is answered with a response instead of an acknowledge
    {
        name: 'setRs232Mode',
        label: 'Set RS232 mode',
        command: [0x00, 0x9B],
        arg: [{
            writer: writer.rs232Mode,
            name: 'mode',
            label: 'mode'
        }],
        response: [0x00, 0x9C],
        description: [{
            length: 1,
            reader: reader.choice(['disconnected', 'pcOnly', 'ccEaseOnly', 'pcMaster', 'pcLog']),
            name: 'mode',
            label: 'mode'
        }]
    }
];

const isSameCode = (a, b) => a[0] === b[0] && a[1] === b[1];

const byName = (name) => commands.find((command) => command.name === name);

module.exports = {
    isSameCode,
    byName,
    byResponse(response) {
        return commands.find((command) => command.response && isSameCode(command.response, response));
    },
    list() {
        return commands;
    },
    // Build the frame for a command. Throws an error if the command is unknown or the parameters are invalid.
    encode(name, params) {
        const command = byName(name);
        if (!command) throw new Error(`Command "${name}" unknown.`);
        const data = command.arg.map((arg) => arg.writer((params ?? {})[arg.name], arg.name));
        return buildFrame(command.command, data);
    }
};

'use strict';

// Checks the library with a real device.
//
//   node tools/checkDevice.js /dev/ttyUSB0           reads only
//   node tools/checkDevice.js /dev/ttyUSB0 --write   writes the current settings back, unchanged
const { promisify } = require('util');
const Comfoair = require('..');

const [port, option] = process.argv.slice(2);
if (!port) {
    console.error('usage: node tools/checkDevice.js <port> [--write]');
    process.exit(1);
}

const LEVELS = [undefined, 'away', 'low', 'middle', 'high'];
let failed = 0;

const vent = new Comfoair({ port });
const run = promisify(vent.runCommand.bind(vent));

const check = async (name, params = {}) => {
    try {
        const response = await run(name, params);
        if (!response.valid) throw new Error(response.error);
        const { description, ...values } = response.payload || {};
        console.log(`OK    ${name} ${JSON.stringify(params)}`);
        Object.entries(values).forEach(([key, { value, unit }]) => {
            console.log(`        ${key}: ${typeof value === 'object' ? JSON.stringify(value) : value} ${unit || ''}`);
        });
        return description && values;
    } catch (err) {
        failed++;
        console.log(`ERROR ${name}: ${err.message}`);
        return undefined;
    }
};

const main = async () => {
    const results = {};
    for (const { name, response } of Comfoair.getAvailableCommands()) {
        if (response) results[name] = await check(name);
    }

    if (option === '--write') {
        const { getTemperatures: temperatures, getVentilationLevel: levels } = results;
        if (temperatures) await check('setComfortTemperature', { temperature: temperatures.comfort.value });
        if (levels) {
            const names = ['exhaustAway', 'exhaustLow', 'exhaustMiddle', 'exhaustHigh', 'supplyAway', 'supplyLow', 'supplyMiddle', 'supplyHigh'];
            await check('setVentilationLevel', Object.fromEntries(names.map((name) => [name, levels[name].value])));
            const level = LEVELS[levels.currentLevel.value];
            if (level) await check('setLevel', { level });

            const after = await check('getVentilationLevel');
            const changed = names.filter((name) => !after || after[name].value !== levels[name].value);
            if (changed.length) {
                failed++;
                console.log(`ERROR changed by writing: ${changed.join(', ')}`);
            }
        }
    }

    console.log(failed ? `\n${failed} checks failed` : '\nall checks passed');
    process.exitCode = failed ? 1 : 0;
    vent.close();
};

vent.on('open', main);
vent.on('error', (err) => {
    console.error(err.message);
    process.exitCode = 1;
});

# comfoair

### Reads and controls ventilation devices like Zehnder ComfoAir 350 with **Node.js**

**Comfoair is an open source Node.js implementation of the communication protocol developed and used by Zehnder. You can use this library to control your personal ventilation system.**

This work is based on the [protocol description](http://www.see-solutions.de/sonstiges/Protokollbeschreibung_ComfoAir.pdf) (German), the very useful [openHAB binding 'ComfoAir'](https://www.openhab.org/addons/bindings/comfoair/#comfoair-binding), the fantastic [FHEM module 'ComfoAir'](https://wiki.fhem.de/wiki/ComfoAir) and a little bit of research of my own. I hope you will like it.

### Supports the following systems (afaik)

* Zehnder ComfoAir 350
* StorkAir WHR930
* Wernig/Santos G90-380
* Paul 370 DC

## Status

| Category | Status |
| -------- | ------ |
| Version  | [![npm version](https://badge.fury.io/js/comfoair.svg)](https://www.npmjs.com/package/comfoair) |
| License  | [![npm](https://img.shields.io/npm/l/comfoair.svg)](LICENSE) |
| Tests    | [![test](https://github.com/coolchip/node-comfoair/actions/workflows/test.yml/badge.svg)](https://github.com/coolchip/node-comfoair/actions/workflows/test.yml) |

## Install

Simply

```bash
npm install comfoair
```

Node.js 20 or newer is required. The only dependency is [serialport](https://github.com/serialport/node-serialport). It brings prebuilt binaries for Linux (x64, ARMv6, ARMv7, ARM64), macOS and Windows, so there is no compiler needed on these platforms.

## How to use

Connect your unit via the serial bus and configure the port in your code. The comfoair library uses [serialport](https://github.com/serialport/node-serialport), so you can use every port (and syntax) that serialport supports. The speed (baud) should always be 9600, which is also the default.

If your ventilation device - like mine - is too far away from your controlling system and you have LAN/WLAN access, you can pipe your serial port through Ethernet with ser2net and socat. See this [nice description](https://www.acmesystems.it/socat), for example.

The comfoair library can be used either as a stream or simply by calling the given functions.

## Examples

Choose the style you like.

### By function call

Create an object and call one of the functions listed in the [API](#api).

To get the current temperatures:

```javascript
const Comfoair = require('comfoair');

const ventilation = new Comfoair({
    port: '/dev/ttyUSB0',
    baud: 9600
});

ventilation.on('error', (err) => {
    console.log('ERROR: ' + err.message);
});

ventilation.on('close', () => {
    console.log('Connection to Comfoair closed');
});

ventilation.on('open', () => {
    console.log('Connected to Comfoair :)');

    ventilation.getTemperatures((err, resp) => {
        if (err) console.log(err.message);
        else console.log(resp);

        ventilation.close();
    });
});
```

To set the ventilation level:

```javascript
const Comfoair = require('comfoair');

const ventilation = new Comfoair({
    port: '/dev/ttyUSB0',
    baud: 9600
});

ventilation.on('error', (err) => {
    console.log('ERROR: ' + err.message);
});

ventilation.on('close', () => {
    console.log('Connection to Comfoair closed');
});

ventilation.on('open', () => {
    console.log('Connected to Comfoair :)');

    ventilation.setLevel('middle', (err, resp) => {
        if (err) console.log(err.message);
        else console.log(resp);

        ventilation.close();
    });
});
```

### As streaming object

You can also use it as a duplex stream.

```javascript
const ComfoairStream = require('comfoair').ComfoairStream;

const ventilationStream = new ComfoairStream({
    port: '/dev/ttyUSB0',
    baud: 9600
});

ventilationStream.on('error', (err) => {
    console.log('ERROR: ' + err.message);
});

ventilationStream.on('close', () => {
    console.log('Connection to Comfoair closed');
});

ventilationStream.on('data', chunk => {
    console.log(chunk);
    if (chunk.type === 'RES') {
        ventilationStream.close();
    }
});

const command = {
    name: 'getFanState',
    params: {}
};

ventilationStream.on('open', () => {
    console.log('Connected to Comfoair :)');

    ventilationStream.write(command, (err) => {
        if (err) return console.log('ERROR: ' + err.message);
    });
});
```

## API

Every function takes a callback `(err, response)` as its last parameter. Without a callback the response is emitted as `data` event and an error as `error` event.

If a response was damaged during transmission, even after asking for it a second time, `valid` is `false` and `error` contains the reason.

#### getBootloaderVersion

Request the bootloader version and device name. No parameters required.

```javascript
getBootloaderVersion(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Bootloader version",
        "major": {
            "value": 3,
            "label": "Version Major"
        },
        "minor": {
            "value": 60,
            "label": "Version Minor"
        },
        "beta": {
            "value": 32,
            "label": "Beta"
        },
        "deviceName": {
            "value": "CA350 luxe",
            "label": "Device name"
        }
    }
}
```

#### getFirmwareVersion

Request the firmware version and device name. No parameters required.

```javascript
getFirmwareVersion(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Firmware version",
        "major": {
            "value": 3,
            "label": "Version Major"
        },
        "minor": {
            "value": 60,
            "label": "Version Minor"
        },
        "beta": {
            "value": 32,
            "label": "Beta"
        },
        "deviceName": {
            "value": "CA350 luxe",
            "label": "Device name"
        }
    }
}
```

#### getFanState

Request the state of the supply and exhaust fans. No parameters required.

```javascript
getFanState(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Fan state",
        "supplyAir": {
            "value": 35,
            "label": "Supply air",
            "unit": "%"
        },
        "outgoingAir": {
            "value": 35,
            "label": "Outgoing air",
            "unit": "%"
        },
        "rotationsSupply": {
            "value": 1138,
            "label": "Rotations supply",
            "unit": "rpm"
        },
        "rotationsOutgoing": {
            "value": 1120,
            "label": "Rotations outgoing",
            "unit": "rpm"
        }
    }
}
```

#### getFlapState

Request the state of the bypass and preheater. No parameters required.

```javascript
getFlapState(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Flap state",
        "bypass": {
            "value": 0,
            "label": "Bypass",
            "unit": "%"
        },
        "preheat": {
            "value": "Unknown",
            "label": "Preheat"
        },
        "bypassMotorCurrent": {
            "value": 0,
            "label": "Bypass Motor Current",
            "unit": "A"
        },
        "preheatMotorCurrent": {
            "value": 0,
            "label": "Preheat Motor Current",
            "unit": "A"
        }
    }
}
```

#### getBypassControllerState

Request the state of the bypass controller. No parameters required.

```javascript
getBypassControllerState(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Bypass controller state",
        "ignore": {
            "value": 0,
            "label": "ignore"
        },
        "bypassCoefficient": {
            "value": 5,
            "label": "Bypass coefficient"
        },
        "bypassLevel": {
            "value": 0,
            "label": "Bypass level"
        },
        "bypassAdjustment": {
            "value": 5,
            "label": "Bypass adjustment"
        },
        "summerMode": {
            "value": "No (winter)",
            "label": "Summer mode"
        }
    }
}
```

#### getOperatingHours

Request the operating hours of the different modes. No parameters required.

```javascript
getOperatingHours(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Operating hours",
        "away": {
            "value": 13492,
            "label": "away",
            "unit": "h"
        },
        "low": {
            "value": 12833,
            "label": "low",
            "unit": "h"
        },
        "middle": {
            "value": 7699,
            "label": "middle",
            "unit": "h"
        },
        "frostProtection": {
            "value": 662,
            "label": "frost protection",
            "unit": "h"
        },
        "preHeating": {
            "value": 0,
            "label": "preheating",
            "unit": "h"
        },
        "bypassOpen": {
            "value": 10008,
            "label": "bypass open",
            "unit": "h"
        },
        "filter": {
            "value": 1825,
            "label": "filter",
            "unit": "h"
        },
        "high": {
            "value": 1068,
            "label": "high",
            "unit": "h"
        }
    }
}
```

#### getVentilationLevel

Request the ventilation levels. No parameters required.

```javascript
getVentilationLevel(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Get ventilation levels",
        "exhaustAway": {
            "value": 15,
            "label": "Exhaust fan level away",
            "unit": "%"
        },
        "exhaustLow": {
            "value": 35,
            "label": "Exhaust fan level low",
            "unit": "%"
        },
        "exhaustMiddle": {
            "value": 50,
            "label": "Exhaust fan level middle",
            "unit": "%"
        },
        "supplyAway": {
            "value": 15,
            "label": "Supply fan level away",
            "unit": "%"
        },
        "supplyLow": {
            "value": 35,
            "label": "Supply fan level low",
            "unit": "%"
        },
        "supplyMiddle": {
            "value": 50,
            "label": "Supply fan level middle",
            "unit": "%"
        },
        "exhaustCurrent": {
            "value": 15,
            "label": "Current exhaust fan level",
            "unit": "%"
        },
        "supplyCurrent": {
            "value": 15,
            "label": "Current supply fan level",
            "unit": "%"
        },
        "currentLevel": {
            "value": 1,
            "label": "Current ventilation level"
        },
        "supplyFanRunning": {
            "value": true,
            "label": "Supply fan is running"
        },
        "exhaustHigh": {
            "value": 70,
            "label": "Exhaust fan level high",
            "unit": "%"
        },
        "supplyHigh": {
            "value": 70,
            "label": "Supply fan level high",
            "unit": "%"
        }
    }
}
```

#### getTemperatures

Request the current temperatures. No parameters required.

```javascript
getTemperatures(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Temperatures",
        "comfort": {
            "value": 21,
            "label": "comfort",
            "unit": "°C"
        },
        "outsideAir": {
            "value": 11,
            "label": "outside air",
            "unit": "°C"
        },
        "supplyAir": {
            "value": 20.5,
            "label": "supply air",
            "unit": "°C"
        },
        "outgoingAir": {
            "value": 19.5,
            "label": "outgoing air",
            "unit": "°C"
        },
        "exhaustAir": {
            "value": 11.5,
            "label": "exhaust air",
            "unit": "°C"
        },
        "sensorConnected": {
            "value": {
                "outside air": true,
                "supply air": true,
                "outgoing air": true,
                "outgoning air": true,
                "exhaust air": true,
                "ground heat exchanger": false,
                "preheater": false,
                "cooker hood": false
            },
            "label": "sensor connected"
        },
        "groundHeatExchanger": {
            "value": 0,
            "label": "ground heat exchanger",
            "unit": "°C"
        },
        "preheating": {
            "value": 0,
            "label": "preheating",
            "unit": "°C"
        },
        "cookerHood": {
            "value": 0,
            "label": "cooker hood",
            "unit": "°C"
        }
    }
}
```

`outgoning air` is a misspelled duplicate of `outgoing air`. It is deprecated and only kept for compatibility.

#### getTemperatureStates

Request the temperature states. No parameters required.

```javascript
getTemperatureStates(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Temperature states",
        "outsideAir": {
            "value": 11,
            "label": "outside air",
            "unit": "°C"
        },
        "supplyAir": {
            "value": 20.5,
            "label": "supply air",
            "unit": "°C"
        },
        "outgoingAir": {
            "value": 19,
            "label": "outgoing air",
            "unit": "°C"
        },
        "exhaustAir": {
            "value": 11.5,
            "label": "exhaust air",
            "unit": "°C"
        }
    }
}
```

#### getFaults

Request the operating faults. No parameters required.

```javascript
getFaults(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Operating faults",
        "currentErrorA": {
            "value": "A0",
            "label": "current error A"
        },
        "currentErrorE": {
            "value": 0,
            "label": "current error E"
        },
        "lastErrorA": {
            "value": "A0",
            "label": "last error A"
        },
        "lastErrorE": {
            "value": 0,
            "label": "last error E"
        },
        "penultimateErrorA": {
            "value": "A0",
            "label": "penultimate error A"
        },
        "penultimateErrorE": {
            "value": 0,
            "label": "penultimate error E"
        },
        "antepenultimateErrorA": {
            "value": "A0",
            "label": "antepenultimate error A"
        },
        "antepenultimateErrorE": {
            "value": 0,
            "label": "antepenultimate error E"
        },
        "replaceFilter": {
            "value": true,
            "label": "replace filter"
        },
        "currentErrorEA": {
            "value": 0,
            "label": "current error EA"
        },
        "lastErrorEA": {
            "value": 0,
            "label": "last error EA"
        },
        "penultimateErrorEA": {
            "value": 0,
            "label": "penultimate error EA"
        },
        "antepenultimateErrorEA": {
            "value": 0,
            "label": "antepenultimate error EA"
        },
        "currentErrorAHigh": {
            "value": 0,
            "label": "current error A high"
        },
        "lastErrorAHigh": {
            "value": 0,
            "label": "last error A high"
        },
        "penultimateErrorAHigh": {
            "value": 0,
            "label": "penultimate error A high"
        },
        "antepenultimateErrorAHigh": {
            "value": 0,
            "label": "antepenultimate error A high"
        }
    }
}
```

Each error byte sent by the device is a bitmask (according to the protocol description):

| Field         | Returned as                | Bit 0 (0x01) | ... | Bit 6 (0x40) | Bit 7 (0x80) |
|:--------------|:---------------------------|:-------------|:----|:-------------|:-------------|
| `*ErrorA`     | text, `"A0"` for no error  | A1           | ... | A7           | A8           |
| `*ErrorAHigh` | number, `0` for no error   | A9           | ... | A15          | A0           |
| `*ErrorE`     | number, `0` for no error   | E1           | ... | E7           | E8           |
| `*ErrorEA`    | number, `0` for no error   | EA1          | ... | EA7          | EA8          |

Example: `currentErrorA = "A5"` means error A5, `currentErrorAHigh = 128` (0x80) means the real error A0. If there is more than one error A, the one with the highest number is returned.

#### setLevel

Set the ventilation level.

| Parameter | Type          | Description                                         |
|:----------|:--------------|:----------------------------------------------------|
| level     | string/number | 'away', 'low', 'middle', 'high', 0, 1, 2, 3, 'auto' |

'away' is the same as 0, 'low' is the same as 1 and so on. The numbers 0 to 3 can also be passed as strings. The setting 'auto' seems to be for the external panel of the ventilation system and isn't tested.

```javascript
setLevel('high', callback);
```

Response

```json
{
    "type": "ACK",
    "valid": true
}
```

#### setComfortTemperature

Set the comfort temperature.

| Parameter   | Type   | Description                                       |
|:------------|:-------|:--------------------------------------------------|
| temperature | number | Temperature to be held by the device, 10 to 30 °C |

```javascript
setComfortTemperature(20, callback);
```

Response

```json
{
    "type": "ACK",
    "valid": true
}
```

#### setVentilationLevel

Set the rotation speed (0 to 100 %) of the different ventilation levels for the supply and exhaust fans. All parameters are required.

| Parameter     | Type   | Description                         |
|:--------------|:-------|:------------------------------------|
| exhaustAway   | number | Speed for away level, exhaust fan   |
| exhaustLow    | number | Speed for low level, exhaust fan    |
| exhaustMiddle | number | Speed for middle level, exhaust fan |
| exhaustHigh   | number | Speed for high level, exhaust fan   |
| supplyAway    | number | Speed for away level, supply fan    |
| supplyLow     | number | Speed for low level, supply fan     |
| supplyMiddle  | number | Speed for middle level, supply fan  |
| supplyHigh    | number | Speed for high level, supply fan    |

```javascript
setVentilationLevel(15, 35, 50, 70, 15, 35, 50, 70, callback);
```

Response

```json
{
    "type": "ACK",
    "valid": true
}
```

#### reset

Reset faults, settings or the filter timer, or run a self test. Omitted parameters are treated as `false`.

| Parameter        | Type    | Description            |
|:-----------------|:--------|:-----------------------|
| resetFaults      | boolean | Clear all faults       |
| resetSettings    | boolean | Reset the settings     |
| runSelfTest      | boolean | Run a self test        |
| resetFilterTimer | boolean | Reset the filter timer |

```javascript
reset(false, false, false, true, callback);
```

Response

```json
{
    "type": "ACK",
    "valid": true
}
```

#### runCommand

It is also possible to pass the name of the command as a string and its parameters as an object.

```javascript
const commandName = 'setLevel';
const params = { level: 'away' };

runCommand(commandName, params, (err, response) => {
    if (err) return console.log(err.message);
    console.log(response);
});
```

#### listPorts

List the serial ports of your machine. This is a static function, takes no callback and returns a promise.

```javascript
Comfoair.listPorts().then((ports) => console.log(ports.map(({ path }) => path)));
```

#### getAvailableCommands

Get a list of all commands with their names, labels, arguments and response fields. This is a static function and returns the list directly.

```javascript
console.log(Comfoair.getAvailableCommands());
```

### Additional info from [VincentSC](https://github.com/VincentSC)
Zehnder talks about intake, exhaust, supply and extract, or extract, supply, incoming and outgoing.

This library uses supply, exhaust, outgoing and outside.

![intake-exhaust-supply-extract](https://github.com/coolchip/node-red-contrib-comfoair/blob/master/image1.png?raw=true)

![image](https://github.com/coolchip/node-red-contrib-comfoair/blob/master/image2.png?raw=true)

This is my guess how it translates:
- `outside` = intake / incoming
- `supply` = supply
- `exhaust` = extract
- `outgoing` = exhaust / outgoing

## Test it with your device

The check is not part of the npm package, so clone this repository first. It reads all values of your device once. With `--write` it also writes the current settings back, unchanged.

```bash
git clone https://github.com/coolchip/node-comfoair.git
cd node-comfoair
npm install
node tools/checkDevice.js /dev/ttyUSB0
```

## Migration to 2.x.x

The functions, their parameters and the format of the responses are the same, but some values are corrected, see the [CHANGELOG](https://github.com/coolchip/node-comfoair/blob/master/CHANGELOG.md). You need Node.js 20 or newer and have to pass valid parameters:

- `setComfortTemperature` rejects temperatures below 10 °C and above 30 °C. In 1.x a temperature passed as text was set 20 degrees too low or to -20 °C. If you worked around this by sending `"39.00"` for 19 °C, send `19` now.
- `setVentilationLevel` needs all of its parameters. In 1.x a missing one was set to 0 %.

## Migration to 1.x.x

There are only tiny API changes. The main difference is in using this module in streaming mode. In version 0.x.x you could simply use the same module for function calls and streaming. Starting with 1.0.0 you have to choose the streaming module explicitly.

0.x.x
```javascript
const Comfoair = require('comfoair');

const ventilationStream = new Comfoair({
    port: '/dev/ttyUSB0',
    baud: 9600
});
```

1.x.x
```javascript
const ComfoairStream = require('comfoair').ComfoairStream;

const ventilationStream = new ComfoairStream({
    port: '/dev/ttyUSB0',
    baud: 9600
});
```

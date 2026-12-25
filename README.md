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
            "label": "Bypass Motor Current"
        },
        "preheatMotorCurrent": {
            "value": 0,
            "label": "Preheat Motor Current"
        }
    }
}
```

The motor currents are raw values of the analog-to-digital converter.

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

#### getStatus

Request the equipment of the device. No parameters required.

```javascript
getStatus(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Status",
        "preheaterPresent": {
            "value": false,
            "label": "preheater present"
        },
        "bypassPresent": {
            "value": true,
            "label": "bypass present"
        },
        "type": {
            "value": "left",
            "label": "type"
        },
        "size": {
            "value": "small",
            "label": "size"
        },
        "options": {
            "value": {
                "fireplace": false,
                "cooker hood": false,
                "heater": false,
                "heater PWM mode": false
            },
            "label": "options"
        },
        "ignore": {
            "value": 0,
            "label": "ignore"
        },
        "activeMenus": {
            "value": {
                "P10": false,
                "P11": false,
                "P12": false,
                "P13": false,
                "P14": false,
                "P15": false,
                "P16": false,
                "P17": false,
                "P18": false,
                "P19": false,
                "P90": false,
                "P91": false,
                "P92": false,
                "P93": false,
                "P94": false,
                "P95": false,
                "P96": false
            },
            "label": "active menus"
        },
        "enthalpy": {
            "value": "absent",
            "label": "enthalpy sensor"
        },
        "groundHeatExchanger": {
            "value": "absent",
            "label": "ground heat exchanger"
        }
    }
}
```

`type` is `left` or `right`, `size` is `large` or `small`. `enthalpy` is `absent`, `present` or `without sensor`, `groundHeatExchanger` is `absent`, `controlled` or `uncontrolled`. `activeMenus` shows which of the menus P10 to P19 and P90 to P96 of the operating unit are active.

#### getDelays

Request the delays and the filter interval. No parameters required.

```javascript
getDelays(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Delays",
        "bathroomSwitchOnDelay": {
            "value": 0,
            "label": "bathroom switch on delay",
            "unit": "min"
        },
        "bathroomSwitchOffDelay": {
            "value": 30,
            "label": "bathroom switch off delay",
            "unit": "min"
        },
        "l1OffDelay": {
            "value": 0,
            "label": "L1 off delay",
            "unit": "min"
        },
        "boostVentilation": {
            "value": 30,
            "label": "boost ventilation",
            "unit": "min"
        },
        "filterInterval": {
            "value": 26,
            "label": "filter interval",
            "unit": "weeks"
        },
        "rfHighTimeShort": {
            "value": 10,
            "label": "RF high time short",
            "unit": "min"
        },
        "rfHighTimeLong": {
            "value": 30,
            "label": "RF high time long",
            "unit": "min"
        },
        "cookerHoodOffDelay": {
            "value": 0,
            "label": "cooker hood off delay",
            "unit": "min"
        }
    }
}
```

#### getPreheaterState

Request the state of the preheater and the frost protection. No parameters required.

```javascript
getPreheaterState(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Preheater state",
        "preheat": {
            "value": "Unknown",
            "label": "Preheat"
        },
        "frostProtection": {
            "value": false,
            "label": "frost protection is active"
        },
        "preheating": {
            "value": false,
            "label": "preheating is active"
        },
        "frostMinutes": {
            "value": 0,
            "label": "frost minutes",
            "unit": "min"
        },
        "frostSafety": {
            "value": 3,
            "label": "frost safety"
        }
    }
}
```

`frostSafety` is `extra safe`, `safe` or a number, if its meaning is unknown.

#### getInputs

Request the state of the level switch and the switching inputs. No parameters required.

```javascript
getInputs(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Inputs",
        "levelSwitch": {
            "value": {
                "L1": false,
                "L2": false
            },
            "label": "level switch"
        },
        "switches": {
            "value": {
                "bathroom": false,
                "cooker hood": false,
                "external filter": false,
                "heat recovery": false,
                "bathroom 2": false
            },
            "label": "switches"
        }
    }
}
```

#### getSensorData

Request the values of the enthalpy sensor and the analog inputs. No parameters required.

```javascript
getSensorData(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Sensor data",
        "enthalpyTemperature": {
            "value": -20,
            "label": "enthalpy sensor temperature",
            "unit": "°C"
        },
        "enthalpyHumidity": {
            "value": 0,
            "label": "enthalpy sensor humidity",
            "unit": "%"
        },
        "analog1": {
            "value": 0,
            "label": "analog 1",
            "unit": "%"
        },
        "analog2": {
            "value": 0,
            "label": "analog 2",
            "unit": "%"
        },
        "enthalpyCoefficient": {
            "value": 0,
            "label": "enthalpy coefficient",
            "unit": "%"
        },
        "enthalpyTimer": {
            "value": 0,
            "label": "enthalpy timer",
            "unit": "min"
        },
        "ignore": {
            "value": 0,
            "label": "ignore"
        },
        "analog1SupplyDesired": {
            "value": 0,
            "label": "analog 1 supply desired",
            "unit": "%"
        },
        "analog1ExhaustDesired": {
            "value": 0,
            "label": "analog 1 exhaust desired",
            "unit": "%"
        },
        "analog2SupplyDesired": {
            "value": 0,
            "label": "analog 2 supply desired",
            "unit": "%"
        },
        "analog2ExhaustDesired": {
            "value": 0,
            "label": "analog 2 exhaust desired",
            "unit": "%"
        },
        "analog3": {
            "value": 0,
            "label": "analog 3",
            "unit": "%"
        },
        "analog4": {
            "value": 0,
            "label": "analog 4",
            "unit": "%"
        },
        "analog3SupplyDesired": {
            "value": 0,
            "label": "analog 3 supply desired",
            "unit": "%"
        },
        "analog3ExhaustDesired": {
            "value": 0,
            "label": "analog 3 exhaust desired",
            "unit": "%"
        },
        "analog4SupplyDesired": {
            "value": 0,
            "label": "analog 4 supply desired",
            "unit": "%"
        },
        "analog4ExhaustDesired": {
            "value": 0,
            "label": "analog 4 exhaust desired",
            "unit": "%"
        }
    }
}
```

The values are only meaningful if the sensor is present. Without an enthalpy sensor its temperature is -20 °C.

#### getHeaterSettings

Request the settings of the ground heat exchanger, the cooker hood and the heater. No parameters required.

```javascript
getHeaterSettings(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Heater settings",
        "groundHeatExchangerLow": {
            "value": 7,
            "label": "ground heat exchanger low",
            "unit": "°C"
        },
        "groundHeatExchangerHigh": {
            "value": 23,
            "label": "ground heat exchanger high",
            "unit": "°C"
        },
        "groundHeatExchangerSpeedUp": {
            "value": 0,
            "label": "ground heat exchanger speed up",
            "unit": "%"
        },
        "cookerHoodSpeedUp": {
            "value": 10,
            "label": "cooker hood speed up",
            "unit": "%"
        },
        "heaterPower": {
            "value": 0,
            "label": "heater power"
        },
        "heaterPowerI": {
            "value": 0,
            "label": "heater power I parameter"
        },
        "heaterTemperature": {
            "value": 18,
            "label": "heater desired temperature",
            "unit": "°C"
        }
    }
}
```

#### getConnectorBoardVersion

Request the version of the connector board and of the operating units. No parameters required.

```javascript
getConnectorBoardVersion(callback);
```

Response

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Connector board version",
        "major": {
            "value": 3,
            "label": "Version Major"
        },
        "minor": {
            "value": 22,
            "label": "Version Minor"
        },
        "deviceName": {
            "value": "Luxe CA350",
            "label": "Device name"
        },
        "versionCcEase": {
            "value": "0.0",
            "label": "Version CC-Ease"
        },
        "versionCcLuxe": {
            "value": "0.0",
            "label": "Version CC-Luxe"
        }
    }
}
```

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

#### setDelays

Set the delays and the filter interval. All parameters are required and have to be integers from 0 to 255. To change only some of them, read the current ones with `getDelays` first.

| Parameter              | Type   | Description                                        |
|:-----------------------|:-------|:---------------------------------------------------|
| bathroomSwitchOnDelay  | number | Switch-on delay of the bathroom switch in minutes  |
| bathroomSwitchOffDelay | number | Switch-off delay of the bathroom switch in minutes |
| l1OffDelay             | number | Switch-off delay of L1 in minutes                  |
| boostVentilation       | number | Duration of the boost ventilation in minutes       |
| filterInterval         | number | Time until the filter has to be replaced in weeks  |
| rfHighTimeShort        | number | Short time for level high by RF in minutes         |
| rfHighTimeLong         | number | Long time for level high by RF in minutes          |
| cookerHoodOffDelay     | number | Switch-off delay of the cooker hood in minutes     |

```javascript
setDelays({
    bathroomSwitchOnDelay: 0,
    bathroomSwitchOffDelay: 30,
    l1OffDelay: 0,
    boostVentilation: 30,
    filterInterval: 26,
    rfHighTimeShort: 10,
    rfHighTimeLong: 30,
    cookerHoodOffDelay: 0
}, callback);
```

Response

```json
{
    "type": "ACK",
    "valid": true
}
```

#### setHeaterSettings

Set the settings of the ground heat exchanger, the cooker hood and the heater. All parameters are required. To change only some of them, read the current ones with `getHeaterSettings` first.

| Parameter                  | Type   | Description                                                |
|:---------------------------|:-------|:-----------------------------------------------------------|
| groundHeatExchangerLow     | number | Lower temperature, integer from 0 to 50 °C                 |
| groundHeatExchangerHigh    | number | Upper temperature, integer from 0 to 50 °C                 |
| groundHeatExchangerSpeedUp | number | Speed up by the ground heat exchanger, 0 to 100 %          |
| cookerHoodSpeedUp          | number | Speed up by the cooker hood, 0 to 100 %                    |
| heaterTemperature          | number | Desired temperature of the heater, integer from 0 to 50 °C |

```javascript
setHeaterSettings({
    groundHeatExchangerLow: 7,
    groundHeatExchangerHigh: 23,
    groundHeatExchangerSpeedUp: 0,
    cookerHoodSpeedUp: 10,
    heaterTemperature: 18
}, callback);
```

Response

```json
{
    "type": "ACK",
    "valid": true
}
```

#### setRs232Mode

Set who is connected to the serial interface of the device.

| Parameter | Type          | Description                                                         |
|:----------|:--------------|:--------------------------------------------------------------------|
| mode      | string/number | 'end' (0), 'pcOnly' (1), 'pcMaster' (3), 'pcLog' (4)                |

**Be careful:** The operating unit at the wall may not work until you set the mode 'end'. This function is not tested with a real device.

```javascript
setRs232Mode('pcMaster', callback);
```

The device answers with the current mode: 'disconnected', 'pcOnly', 'ccEaseOnly', 'pcMaster' or 'pcLog'.

```json
{
    "type": "RES",
    "valid": true,
    "payload": {
        "description": "Set RS232 mode",
        "mode": {
            "value": "pcMaster",
            "label": "mode"
        }
    }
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

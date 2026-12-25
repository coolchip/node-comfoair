# Changelog

## 2.1.0

### Added

- reading commands `getStatus`, `getDelays`, `getPreheaterState`, `getInputs`, `getSensorData`, `getHeaterSettings` and `getConnectorBoardVersion`
- writing commands `setDelays`, `setHeaterSettings` and `setRs232Mode`
- `getTemperatures`: `outgoing air` in `sensorConnected`, the misspelled `outgoning air` is deprecated but still available

### Fixed

- `getFlapState`: the motor currents are raw values and have no unit, `A` was wrong

## 2.0.0

### Breaking changes

- Node.js 20 or newer is required
- invalid parameters are rejected with an error instead of sending wrong values
  - `setVentilationLevel`: missing levels were set to 0 %
  - `setComfortTemperature`: temperatures given as text were set to wrong values, now 10 to 30 °C are allowed
  - `reset`: the text `'false'` was treated as `true`
- corrected values
  - `getFaults`: number of error A was one too low, A1 and A8 were reported as `"A0"` (thanks to [joergspiegel](https://github.com/joergspiegel))
  - temperatures above 43.5 °C and other bytes above 127 were negative
  - operating hours above 32767 were negative (thanks to [joergspiegel](https://github.com/joergspiegel))
  - 0 rpm instead of `Infinity` if a fan stands still
  - `bypass` is `undefined` if unknown, instead of -1
  - label of `supplyHigh`, units of `supplyCurrent` and `currentLevel`

### Fixed

- an unknown level or missing parameters crashed the whole process
- responses containing the bytes 7 and 15 in a row were discarded
- a single additional zero byte in a response, as delivered by some serial lines, made it invalid or swallowed the following acknowledges, which led to timeouts
- late responses were taken as answer to the next command
- commands waiting in the queue never called back when the connection was closed
- closing a connection twice or while opening
- the `ComfoairStream` stays usable after an invalid command, `passAcks: false` works

### Added

- `Comfoair.listPorts()`
- damaged responses are requested once again
- `tools/checkDevice.js` to check the library with a real device

### Changed

- serialport 13, with prebuilt binaries for Alpine Linux on ARM, too
- removed the dependencies buffer-replace and queue

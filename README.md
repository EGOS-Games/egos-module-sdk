# EGOS Module SDK

A comprehensive SDK for building reliable hardware modules for the EGOS system.

## Features

### Input Components
- **BaseInput**: Foundation class with lifecycle management, error handling, and debouncing
- **SerialInput**: For QR scanners, barcode readers, and serial-based devices
- **PollingInput**: For RFID readers and other polling-based hardware

### Output Components
- **LED**: one LED on a Raspberry Pi pin (physical numbering), on/off, or dimmable with hardware PWM (below)

### Key Improvements
- **Resource Management**: Proper cleanup prevents memory leaks
- **Error Recovery**: Exponential backoff and automatic reconnection
- **Debouncing**: LRU cache-based duplicate prevention
- **Health Monitoring**: Built-in status tracking and reporting
- **Graceful Degradation**: System continues operating if components fail

## Installation

For local development:
```bash
npm link egos-module-sdk
```

For production:
```bash
npm install egos-module-sdk
```

## Usage

### Basic Serial Input (QR Reader)
```javascript
const { SerialInput } = require('egos-module-sdk');

const qrReader = new SerialInput({
    port: '/dev/ttyS0',
    baudRate: 115200,
    debounceTime: 1000,
    onCode: (code) => {
        console.log('QR Code:', code);
    }
});

await qrReader.start();
```

### Basic Polling Input (RFID Reader)
```javascript
const { PollingInput } = require('egos-module-sdk');

class RfidReader extends PollingInput {
    async readFromHardware() {
        // Implement your RFID read logic
        return await rfid.read();
    }
}

const rfidReader = new RfidReader({
    pollInterval: 200,
    debounceTime: 3000,
    onCode: (code) => {
        console.log('RFID Tag:', code);
    }
});

await rfidReader.start();
```

### LED: on/off, or dimmable with hardware PWM (egos-cloud#1608)

```javascript
const { LED } = require('egos-module-sdk');

// Hardware PWM needs rpio's full /dev/mem access (run as root). Call once,
// before creating any LED, when one of them dims.
LED.initPwm();

const plain = new LED({ pin: 29 });              // on/off
const dimmable = new LED({ pin: 12, pwm: true }); // dims

dimmable.setBrightness(40);  // 0-100; kept while off, used when lit
dimmable.set(true);          // lit at 40%
plain.setBrightness(40);     // throws: it can't dim
```

- **PWM pins:** only physical pins **12 and 32 (PWM channel 0)** and **33 and 35 (channel 1)** have hardware PWM. `pwm: true` on any other pin throws.
- **Shared duty cycle:** pins on one channel share a duty cycle, so at most two LEDs dim independently. `LED.hardwarePwmChannel(pin)` gives a pin's channel (0, 1 or null), so a module can refuse two dimmable LEDs on one channel.
- **Brightness:** 0-100 maps onto 1024 PWM steps at about 1.2 kHz. A blink lights at the brightness.
- **Tests:** the logic is in `LedDriver`, which takes the GPIO library, so `npm test` runs it with a fake (rpio only loads on a Pi).

### MQTT QoS

`MQTTClient` publishes **inputs** (`{moduleId}/device/{deviceId}/input`) and **device states** (`.../state`) at **QoS 1**, at least once (egos-cloud#320). The controller forwards them to the cloud at QoS 1 as well, from the controller release after 1.0.58 on. Everything else (output errors, credentials replies, registration) stays at QoS 0. `publish(topic, message, deviceId, options)` takes mqtt.js options for a module's own messages; the default is `{ qos: 0 }`.

**ESP32 modules stay at QoS 0.** The Arduino SDK (egos-sdk-arduino) uses PubSubClient, which can only publish at QoS 0. Their inputs are at most once from the module, and the controller forwards them to the cloud at QoS 1.

## Development Setup

1. Clone the repository
2. Install dependencies: `npm install`
3. Link for local development: `npm link`
4. In your module project: `npm link egos-module-sdk`

## Publishing

1. Update version in package.json
2. Run tests: `npm test`
3. Publish: `npm publish`

## License

MIT

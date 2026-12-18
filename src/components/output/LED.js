const rpio = require('rpio');
const { LedDriver, hardwarePwmChannel } = require('./LedDriver');

/**
 * An LED on a Raspberry Pi pin (physical numbering). `new LED({ pin })` is
 * on/off, as before; `new LED({ pin, pwm: true })` dims with hardware PWM on
 * physical pin 12, 32, 33 or 35 (egos-cloud#1608). Call LED.initPwm() once,
 * before creating any LED, when one of them uses PWM.
 */
class LED extends LedDriver {
    constructor(options = {}) {
        super({ ...options, gpio: rpio });
    }

    /**
     * Hardware PWM needs rpio's full /dev/mem access, so the module runs as
     * root. Call before any pin is opened.
     */
    static initPwm() {
        rpio.init({ gpiomem: false, mapping: 'physical' });
    }
}

LED.hardwarePwmChannel = hardwarePwmChannel;

module.exports = LED;

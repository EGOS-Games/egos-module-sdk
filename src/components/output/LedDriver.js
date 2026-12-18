// LedDriver.js
// An LED on one GPIO pin: on/off, or dimmable with hardware PWM
// (egos-cloud#1608, Kevin's contract 2026-12-07). The GPIO library is passed
// in (LED.js passes rpio), so the logic can be tested without a Pi.
//
// Hardware PWM on a Raspberry Pi, physical pin numbers (rpio's default
// mapping): 12 and 32 are PWM channel 0, 33 and 35 channel 1. Pins on one
// channel share a duty cycle, so at most two LEDs dim independently. PWM
// needs rpio initialised with { gpiomem: false } (root); see LED.initPwm().

/** PWM steps: brightness 0-100 maps onto 0..PWM_RANGE. */
const PWM_RANGE = 1024;
/** 19.2 MHz / 16 / 1024 steps: about 1.2 kHz, above visible flicker. */
const PWM_CLOCK_DIVIDER = 16;

const PWM_CHANNEL_BY_PIN = Object.freeze({ 12: 0, 32: 0, 33: 1, 35: 1 });

/** The hardware PWM channel (0 or 1) of a physical pin, or null when it has none. */
function hardwarePwmChannel(pin) {
    return Object.prototype.hasOwnProperty.call(PWM_CHANNEL_BY_PIN, pin) ? PWM_CHANNEL_BY_PIN[pin] : null;
}

// The clock divider is global to the PWM hardware: set it once per library.
const clockSet = new WeakSet();

class LedDriver {
    /**
     * @param {Object} options
     * @param {number} [options.pin=11] - Physical pin number.
     * @param {boolean} [options.pwm=false] - Dim with hardware PWM (pins 12, 32, 33, 35).
     * @param {Object} options.gpio - The GPIO library (rpio, or a test fake).
     */
    constructor({ pin, pwm = false, gpio }) {
        this.pin = pin ?? 11;
        this.gpio = gpio;
        this.pwm = pwm === true;
        if (this.pwm && hardwarePwmChannel(this.pin) === null) {
            throw new Error(`LED pin ${this.pin} has no hardware PWM: dimmable LEDs need physical pin 12, 32, 33 or 35`);
        }
        this.on = false;
        this.brightness = 100;
        this.blinkInterval = null;
        this.isBlinking = false;
        this.setupPin();
    }

    /** True when the LED can dim (hardware PWM). */
    get dimmable() {
        return this.pwm;
    }

    setupPin() {
        if (!this.pwm) {
            this.gpio.open(this.pin, this.gpio.OUTPUT, this.gpio.LOW);
            return;
        }
        this.gpio.open(this.pin, this.gpio.PWM);
        if (!clockSet.has(this.gpio)) {
            this.gpio.pwmSetClockDivider(PWM_CLOCK_DIVIDER);
            clockSet.add(this.gpio);
        }
        this.gpio.pwmSetRange(this.pin, PWM_RANGE);
        this.gpio.pwmSetData(this.pin, 0);
    }

    /** The PWM data for the current brightness. */
    duty() {
        return Math.round((this.brightness / 100) * PWM_RANGE);
    }

    /** Drives the pin: lit (at the brightness, when dimmable) or dark. */
    write(on) {
        if (this.pwm) {
            this.gpio.pwmSetData(this.pin, on ? this.duty() : 0);
        } else {
            this.gpio.write(this.pin, on ? this.gpio.HIGH : this.gpio.LOW);
        }
    }

    turnOn() {
        this.set(true);
    }

    turnOff() {
        this.set(false);
    }

    set(value) {
        this.on = Boolean(value);
        this.write(this.on);
    }

    /**
     * Brightness 0-100 (clamped). Kept while off and used when the LED is
     * next lit. Throws on an LED that can't dim, or for a non-number.
     */
    setBrightness(value) {
        if (!this.pwm) {
            throw new Error(`LED on pin ${this.pin} can't dim: it isn't on a hardware PWM pin`);
        }
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            throw new Error('Invalid brightness: a number from 0 to 100');
        }
        this.brightness = Math.min(Math.max(value, 0), 100);
        if (this.on) this.write(true);
    }

    blink(ms) {
        // Stop any existing blink first
        this.stopBlink();

        // Start new blink interval
        this.isBlinking = true;
        let isOn = false;

        // Initial state
        this.write(false);

        this.blinkInterval = setInterval(() => {
            if (!this.isBlinking) return;

            isOn = !isOn;
            this.write(isOn);
        }, ms);
    }

    stopBlink() {
        if (this.blinkInterval) {
            clearInterval(this.blinkInterval);
            this.blinkInterval = null;
        }
        this.isBlinking = false;
        this.write(false); // Ensure LED is off after stopping blink
    }

    cleanup() {
        this.stopBlink();
        this.gpio.close(this.pin);
    }
}

module.exports = { LedDriver, hardwarePwmChannel, PWM_RANGE, PWM_CLOCK_DIVIDER };

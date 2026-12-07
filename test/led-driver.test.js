// The SDK LED, on/off and hardware-PWM dimming (egos-cloud#1608, Kevin's
// contract 2026-12-07). LedDriver takes the GPIO library, so the tests pass a
// fake one (rpio is native and only loads on a Pi); LED is LedDriver with rpio.
const test = require('node:test');
const assert = require('node:assert/strict');
const { LedDriver, hardwarePwmChannel, PWM_RANGE } = require('../src/components/output/LedDriver');

function fakeGpio() {
    const calls = [];
    const gpio = {
        OUTPUT: 'OUTPUT', PWM: 'PWM', LOW: 0, HIGH: 1,
        open: (...args) => calls.push(['open', ...args]),
        write: (...args) => calls.push(['write', ...args]),
        close: (...args) => calls.push(['close', ...args]),
        pwmSetClockDivider: (...args) => calls.push(['pwmSetClockDivider', ...args]),
        pwmSetRange: (...args) => calls.push(['pwmSetRange', ...args]),
        pwmSetData: (...args) => calls.push(['pwmSetData', ...args]),
    };
    return { gpio, calls, last: (name) => [...calls].reverse().find((c) => c[0] === name) };
}

test('hardware PWM pins: physical 12 and 32 are channel 0, 33 and 35 channel 1', () => {
    assert.equal(hardwarePwmChannel(12), 0);
    assert.equal(hardwarePwmChannel(32), 0);
    assert.equal(hardwarePwmChannel(33), 1);
    assert.equal(hardwarePwmChannel(35), 1);
    for (const pin of [11, 18, 29, 40, undefined]) assert.equal(hardwarePwmChannel(pin), null);
});

test('an on/off LED: open as output, set writes high and low', () => {
    const { gpio, calls } = fakeGpio();
    const led = new LedDriver({ pin: 29, gpio });
    assert.equal(led.dimmable, false);
    led.set(true);
    led.set(false);
    assert.deepEqual(calls, [['open', 29, 'OUTPUT', 0], ['write', 29, 1], ['write', 29, 0]]);
});

test('an on/off LED refuses setBrightness: it can\'t dim', () => {
    const { gpio } = fakeGpio();
    const led = new LedDriver({ pin: 29, gpio });
    assert.throws(() => led.setBrightness(50), /can't dim/);
});

test('a PWM LED opens the pin for PWM with the range, off', () => {
    const { gpio, calls } = fakeGpio();
    const led = new LedDriver({ pin: 12, pwm: true, gpio });
    assert.equal(led.dimmable, true);
    assert.deepEqual(calls.map((c) => c[0]), ['open', 'pwmSetClockDivider', 'pwmSetRange', 'pwmSetData']);
    assert.deepEqual(calls[0], ['open', 12, 'PWM']);
    assert.deepEqual(calls[2], ['pwmSetRange', 12, PWM_RANGE]);
    assert.deepEqual(calls[3], ['pwmSetData', 12, 0]);
});

test('PWM is refused on a pin without hardware PWM, with a clear message', () => {
    const { gpio, calls } = fakeGpio();
    assert.throws(() => new LedDriver({ pin: 29, pwm: true, gpio }), /pin 29 has no hardware PWM/);
    assert.deepEqual(calls, []);
});

test('a PWM LED lights at its brightness, 100 by default', () => {
    const { gpio, last } = fakeGpio();
    const led = new LedDriver({ pin: 33, pwm: true, gpio });
    led.set(true);
    assert.deepEqual(last('pwmSetData'), ['pwmSetData', 33, PWM_RANGE]);
    led.setBrightness(40);
    assert.deepEqual(last('pwmSetData'), ['pwmSetData', 33, Math.round(PWM_RANGE * 0.4)]);
    led.set(false);
    assert.deepEqual(last('pwmSetData'), ['pwmSetData', 33, 0]);
});

test('brightness set while off is kept, and used when it lights', () => {
    const { gpio, calls, last } = fakeGpio();
    const led = new LedDriver({ pin: 12, pwm: true, gpio });
    const before = calls.length;
    led.setBrightness(25);
    assert.equal(calls.length, before, 'off: nothing written');
    led.set(true);
    assert.deepEqual(last('pwmSetData'), ['pwmSetData', 12, Math.round(PWM_RANGE * 0.25)]);
    assert.equal(led.brightness, 25);
});

test('brightness is clamped to 0-100, and a non-number is refused', () => {
    const { gpio } = fakeGpio();
    const led = new LedDriver({ pin: 12, pwm: true, gpio });
    led.setBrightness(150);
    assert.equal(led.brightness, 100);
    led.setBrightness(-3);
    assert.equal(led.brightness, 0);
    assert.throws(() => led.setBrightness('50'), /brightness/);
});

test('the PWM clock divider is set once per GPIO library', () => {
    const { gpio, calls } = fakeGpio();
    new LedDriver({ pin: 12, pwm: true, gpio });
    new LedDriver({ pin: 33, pwm: true, gpio });
    assert.equal(calls.filter((c) => c[0] === 'pwmSetClockDivider').length, 1);
});

test('turnOn and turnOff go through set; cleanup turns a PWM LED off and closes it', () => {
    const { gpio, calls, last } = fakeGpio();
    const led = new LedDriver({ pin: 12, pwm: true, gpio });
    led.turnOn();
    assert.deepEqual(last('pwmSetData'), ['pwmSetData', 12, PWM_RANGE]);
    led.turnOff();
    assert.deepEqual(last('pwmSetData'), ['pwmSetData', 12, 0]);
    led.cleanup();
    assert.deepEqual(calls.at(-1), ['close', 12]);
    assert.deepEqual(calls.at(-2), ['pwmSetData', 12, 0]);
});

test('blink and stopBlink still work on an on/off LED', (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const { gpio, calls } = fakeGpio();
    const led = new LedDriver({ pin: 29, gpio });
    led.blink(100);
    t.mock.timers.tick(100);
    t.mock.timers.tick(100);
    led.stopBlink();
    // blink() stops any blink first (low), starts low, then high, low; stopBlink() low. As before.
    assert.deepEqual(calls.slice(1).map((c) => c[2]), [0, 0, 1, 0, 0]);
    assert.equal(led.isBlinking, false);
});

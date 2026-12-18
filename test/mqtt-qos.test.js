// Inputs and states go out at QoS 1 (egos-cloud#320, Kevin 2026-12-07): at least
// once from the module to the controller, which forwards them to the cloud at
// QoS 1 too. rpio is native and only loads on a Pi, so it is stubbed here; the
// client is built without connecting and given a fake MQTT client.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const load = Module._load;
Module._load = function (request, ...rest) {
    if (request === 'rpio') return {};
    return load.call(this, request, ...rest);
};
const MQTTClient = require('../src/mqtt/MQTTClient');
Module._load = load;

function clientWithFakeMqtt() {
    const published = [];
    const client = Object.create(MQTTClient.prototype);
    client.clientId = 'buttons-0001';
    client.onMessageSent = () => {};
    client.client = { publish: (topic, message, options) => published.push({ topic, message, options }) };
    return { client, published };
}

test('an input is published at QoS 1', () => {
    const { client, published } = clientWithFakeMqtt();
    client.publishInputMessage('button1', { command: 'pressed' });
    assert.deepEqual(published, [{ topic: 'buttons-0001/device/button1/input', message: '{"command":"pressed"}', options: { qos: 1 } }]);
});

test('a device state is published at QoS 1', () => {
    const { client, published } = clientWithFakeMqtt();
    client.publishDeviceStateMessage('button1', { pressed: true });
    assert.equal(published.length, 1);
    assert.equal(published[0].topic, 'buttons-0001/device/button1/state');
    assert.deepEqual(JSON.parse(published[0].message), { moduleId: 'buttons-0001', deviceId: 'button1', state: { pressed: true } });
    assert.deepEqual(published[0].options, { qos: 1 });
});

test('publish takes options; without them it is QoS 0, as before (output errors, credentials replies)', () => {
    const { client, published } = clientWithFakeMqtt();
    client.publish('t/a', 'x', 'd1', { qos: 1, retain: true });
    client.publish('t/b', { a: 1 });
    client.publishOutputErrorMessage('led1', { error: 'bad' });
    assert.deepEqual(published.map((entry) => entry.options), [{ qos: 1, retain: true }, { qos: 0 }, { qos: 0 }]);
    assert.equal(published[1].message, '{"a":1}');
});

test('a publish that throws is logged, not raised', () => {
    const client = Object.create(MQTTClient.prototype);
    client.onMessageSent = () => {};
    client.client = { publish: () => { throw new Error('offline'); } };
    assert.doesNotThrow(() => client.publish('t', 'x'));
});

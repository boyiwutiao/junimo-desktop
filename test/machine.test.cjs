'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const PetMachine = require('../src/machine.js');
const { states } = require('../assets/junimo/manifest.json');

// The clock also lets a cancelled callback run once to reproduce a timer race.
function setup() {
  let now = 0;
  const pending = new Map();
  const changes = [];
  const machine = new PetMachine({
    states,
    onChange: state => changes.push(state),
    setTimeout: (fn, ms) => {
      pending.set(fn, now + ms);
      return fn;
    },
    clearTimeout: handle => pending.delete(handle)
  });
  function tick(ms) {
    const end = now + ms;
    while (pending.size) {
      assert.equal(pending.size, 1, 'there should be only one live timer');
      const [[fn, deadline]] = pending;
      if (deadline > end) break;
      now = deadline;
      pending.delete(fn);
      fn();
    }
    now = end;
    return machine.state;
  }
  return { machine, changes, pending, tick, send: machine.dispatch.bind(machine) };
}

test('startup, hover, leave and idle timeout', () => {
  const { machine, pending, tick, changes, send } = setup();
  assert.deepEqual(changes, ['SLEEP']);
  assert.equal(pending.size, 0);
  send('mouseenter');
  assert.equal(machine.state, 'HOVER');
  send('mouseleave');
  assert.equal(machine.state, 'SLEEP');
  send('mouseenter');
  assert.equal(tick(21999), 'HOVER');
  assert.equal(tick(1), 'SLEEP');
  assert.equal(pending.size, 0);
  send('mouseenter');
  send('idle-timeout');
  assert.equal(machine.state, 'SLEEP');
});

test('transient states use the latest pointer position for recovery', () => {
  const { machine, send, tick } = setup();
  for (const [event, state] of [
    ['click', 'QUESTION'], ['dblclick', 'NOTIFICATION'],
    ['notification', 'NOTIFICATION'], ['special', 'SPECIAL']
  ]) {
    send(event);
    assert.equal(machine.state, state);
    send('mouseenter');
    assert.equal(tick(states[state].duration - 1), state);
    assert.equal(tick(1), 'HOVER');
    send(event);
    send('mouseleave');
    assert.equal(tick(states[state].duration), 'SLEEP');
  }
});

test('typing extends its own timeout without restarting the animation', () => {
  const { changes, send, tick } = setup();
  send('input');
  assert.equal(tick(1200), 'INPUT');
  send('input');
  assert.equal(tick(1599), 'INPUT');
  assert.deepEqual(changes, ['SLEEP', 'INPUT']);
  assert.equal(tick(1), 'SLEEP');
});

test('streaming and ordinary interactions cannot interrupt either generation phase', () => {
  const { machine, send, tick, changes } = setup();
  send('request-start');
  assert.equal(machine.busy, true);
  for (const phase of ['THINKING', 'INPUT']) {
    for (const event of ['mouseenter', 'mouseleave', 'click', 'dblclick', 'input',
      'idle-timeout', 'notification', 'special']) {
      send(event);
      send('request-progress');
      assert.equal(tick(100), phase);
    }
    assert.equal(tick(49), phase);
    tick(1);
  }
  assert.deepEqual(changes, ['SLEEP', 'THINKING', 'INPUT', 'THINKING']);
  send('mouseenter');
  send('request-success');
  assert.equal(machine.busy, false);
  assert.equal(tick(1449), 'SUCCESS_HEART');
  assert.equal(tick(1), 'HOVER');
  send('mouseleave');
  assert.equal(tick(10000), 'SLEEP');
});

test('Codex typing extends the input overlay and resumes the same turn', () => {
  const { machine, send, tick, changes } = setup();
  const turn = { source: 'codex', id: 'turn-a' };
  send('request-start', turn);
  tick(400);
  assert.equal(send('input'), false);
  assert.equal(send('input', { source: 'codex', id: 'other' }), false);
  assert.equal(send('input', { source: 'codex' }), true);
  assert.equal(tick(700), 'INPUT');
  send('input', turn);
  tick(500);
  send('request-start', turn);
  send('request-progress', turn);
  send('mouseenter');
  assert.equal(tick(399), 'INPUT');
  assert.equal(machine.busy, true);
  assert.equal(tick(1), 'THINKING');
  assert.equal(tick(850), 'INPUT');
  assert.equal(tick(850), 'THINKING');
  assert.deepEqual(changes, ['SLEEP', 'THINKING', 'INPUT', 'THINKING', 'INPUT', 'THINKING']);
  assert.equal(send('request-success', turn), true);
  assert.equal(tick(1450), 'HOVER');
  send('request-start', { id: 'external' });
  assert.equal(send('input', { source: 'codex' }), false);
  assert.equal(tick(849), 'THINKING');
});

test('success and error immediately replace Codex typing and cancel its timer', () => {
  for (const [event, state] of [['request-success', 'SUCCESS_HEART'], ['request-error', 'ERROR']]) {
    const { machine, send, tick, pending } = setup();
    const turn = { source: 'codex', id: 'turn-b' };
    send('request-start', turn);
    send('input', turn);
    const [late] = pending.keys();
    tick(200);
    assert.equal(send(event, { id: 'obsolete' }), false);
    assert.equal(send(event, turn), true);
    assert.equal(machine.busy, false);
    assert.equal(machine.state, state);
    late();
    send('mouseenter');
    if (state === 'ERROR') assert.equal(send('input', turn), false);
    assert.equal(tick(states[state].duration - 1), state);
    assert.equal(tick(1), state === 'ERROR' ? 'SLEEP' : 'HOVER');
  }
});

test('tagged requests reject late, duplicate and displaced completions', () => {
  const { machine, send, tick } = setup();
  send('request-start', { id: 'a' });
  tick(700);
  send('request-start', { id: 0, loading: true });
  assert.equal(tick(400), 'LOADING');
  send('request-start', { id: 0 });
  assert.equal(send('request-error', { id: 'a' }), false);
  assert.equal(send('reset', { id: 'a' }), false);
  assert.equal(tick(450), 'INPUT');
  assert.equal(send('request-progress', { id: 'a' }), false);
  assert.equal(send('request-success', { id: 'a' }), false);
  assert.equal(tick(850), 'LOADING');
  assert.equal(send('request-success', { id: 0, smile: true }), true);
  assert.equal(machine.state, 'SUCCESS_SMILE');
  assert.equal(send('request-error', { id: 0 }), false);
  assert.equal(tick(1500), 'SLEEP');
  assert.equal(send('request-progress'), false);
  assert.equal(send('request-success', { id: 0 }), false);
});

test('error remains visible for at least 1.8 s then sleeps, even while hovered', () => {
  const { send, tick, machine } = setup();
  send('request-start');
  assert.equal(tick(850), 'INPUT');
  send('request-error');
  assert.equal(machine.busy, false);
  for (const event of ['mouseenter', 'input', 'click', 'mouseleave', 'dblclick',
    'idle-timeout', 'request-success', 'request-progress', 'mouseenter']) {
    send(event);
    assert.equal(machine.state, 'ERROR');
  }
  assert.equal(tick(1799), 'ERROR');
  assert.equal(tick(1), 'SLEEP');
});

test('manual overrides, reset, invalid states, timer races and destruction', () => {
  const { machine, send, pending, tick } = setup();
  assert.equal(machine.setState('THINKING'), true);
  assert.equal(tick(850), 'INPUT');
  assert.equal(machine.busy, true);
  const [late] = pending.keys();
  machine.setState('SPECIAL');
  late();
  assert.equal(machine.state, 'SPECIAL');
  assert.equal(machine.busy, false);
  assert.equal(machine.setState('constructor'), false);
  assert.equal(machine.setState('UNKNOWN'), false);
  assert.equal(send('unknown'), false);
  assert.equal(machine.state, 'SPECIAL');
  machine.setState('LOADING');
  assert.equal(machine.busy, true);
  send('reset');
  assert.equal(tick(5000), 'SLEEP');
  send('request-start');
  const [afterDestroy] = pending.keys();
  machine.destroy();
  afterDestroy();
  assert.equal(pending.size, 0);
  assert.equal(machine.busy, false);
  assert.equal(send('request-start'), false);
  assert.equal(machine.setState('ERROR'), false);
  assert.equal(machine.state, 'THINKING');
});

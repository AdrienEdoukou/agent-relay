import assert from 'node:assert/strict';
import test from 'node:test';
import { readDate, readOrder } from '../src/orders.mjs';

const targets = { build: {}, review: {} };

test('one step, with a date in any time zone', () => {
  const order = readOrder('to: build\nafter: 2027-01-05T07:30+01:00\n\nFix the test.\nafter: this line is part of the task', targets);
  assert.equal(order.after, Date.parse('2027-01-05T06:30:00Z'));
  assert.deepEqual(order.steps, [{ target: 'build', body: 'Fix the test.\nafter: this line is part of the task' }]);
});

test('several steps', () => {
  const order = readOrder('To: Build\r\n\r\nFix it.\r\n\r\n--- then: review ---\r\nBreak it.', targets);
  assert.deepEqual(order.steps, [{ target: 'build', body: 'Fix it.' }, { target: 'review', body: 'Break it.' }]);
});

test('unclear orders are refused with a reason', () => {
  for (const [text, why] of [
    ['Fix the test.', /first line/], ['', /first line/], ['to: nobody\n\nHi', /Unknown target/], ['to: constructor\n\nHi', /Unknown target/],
    ['to: build\n\n', /nothing to do/], ['to: build\nto: review\n\nHi', /twice/], ['to: build\nafter: 07:30\n\nHi', /time zone/],
    ['to: build\nafter: 2027-01-05T07:30\n\nHi', /time zone/], ['to: build\n\nGo\n--- then: nobody ---\nHi', /Unknown target/],
    [`to: build\n\n${'x'.repeat(70_000)}`, /characters long/], [`to: build\n\nGo${'\n--- then: review ---\nGo'.repeat(6)}`, /6 steps/],
  ]) assert.throws(() => readOrder(text, targets), why, text.slice(0, 40));
});

test('days that do not exist are refused', () => {
  assert.throws(() => readDate('2027-02-30T10:00+01:00'), /No such date/);
  assert.throws(() => readDate('2027-04-31T10:00Z'), /No such date/);
  assert.equal(readDate('2028-02-29 10:00Z'), Date.parse('2028-02-29T10:00:00Z'));
});

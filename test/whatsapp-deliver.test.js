import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeliver } from '../src/whatsapp/deliver.js';

/** A deliver wired to fakes: `active` ids pass the activation gate, and every send is recorded. */
function setup({ active = [], requireActivation = true, sendResult = true } = {}) {
  const sent = [];
  const deliver = createDeliver({
    send: (chatId, message) => {
      sent.push({ chatId, message });
      return sendResult;
    },
    isActive: (id) => active.includes(id),
    requireActivation,
  });
  return { deliver, sent };
}

test('deliver: declines a send to an inactive group, so the job stays pending', async () => {
  const { deliver, sent } = setup();
  assert.equal(await deliver('g@g.us', 'hi'), false); // DECLINE, not a failure
  assert.equal(sent.length, 0);
});

test('deliver: posts to an active group', async () => {
  const { deliver, sent } = setup({ active: ['g@g.us'] });
  assert.equal(await deliver('g@g.us', 'hi'), true);
  assert.deepEqual(sent, [{ chatId: 'g@g.us', message: 'hi' }]);
});

test('deliver: a private chat is never gated', async () => {
  const { deliver, sent } = setup();
  assert.equal(await deliver('u@s.whatsapp.net', 'hi'), true);
  assert.equal(sent.length, 1);
});

test('deliver: with activation not required, an inactive group still receives the send', async () => {
  const { deliver, sent } = setup({ requireActivation: false });
  assert.equal(await deliver('g@g.us', 'hi'), true);
  assert.equal(sent.length, 1);
});

test('deliver: a failed send propagates (false), so the scheduler leaves the job pending', async () => {
  const { deliver } = setup({ active: ['g@g.us'], sendResult: false });
  assert.equal(await deliver('g@g.us', 'hi'), false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateWAMessageContent } from 'baileys';
import { toContent } from '../src/whatsapp/render.js';

test('render: a string becomes a text content object', () => {
  assert.deepEqual(toContent('pong'), { text: 'pong', linkPreview: null });
});

test('render: a { text } object passes through', () => {
  assert.deepEqual(toContent({ text: 'hi' }), { text: 'hi', linkPreview: null });
});

test('render: Baileys does not look for a preview of a link', async () => {
  const asked = [];
  const { extendedTextMessage } = await generateWAMessageContent(toContent('https://example.org/form'), { getUrlInfo: async (url) => { asked.push(url); } });
  assert.equal(extendedTextMessage.text, 'https://example.org/form');
  assert.deepEqual(asked, []);
});

test('render: nullish input renders empty text (never throws)', () => {
  assert.deepEqual(toContent(null), { text: '', linkPreview: null });
  assert.deepEqual(toContent(undefined), { text: '', linkPreview: null });
});

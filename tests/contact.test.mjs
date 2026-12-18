import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import test from 'node:test';
import { createContactServer } from '../server/contact.mjs';

const origin = 'https://marklinsey.com';
const note = { name: 'T & M', email: 't+dog@example.org', message: 'Hi!\nCafé #1?', stamp_code: '' };
let nextIp = 1;

async function start(t, respond = () => Response.json({ id: 'email_123' })) {
  t.mock.method(console, 'info', () => {});
  const calls = [];
  const server = createContactServer('test-key', async (url, options) => {
    calls.push({ url, ...options });
    return respond();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ip = `192.0.2.${nextIp++}`;
  function post(data = note, headers = {}) {
    return fetch(base + '/contact', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...headers },
      body: typeof data === 'string' ? data : JSON.stringify(data),
    });
  }
  return { base, calls, post, server };
}

test('health and preflight do not send mail, and foreign origins cannot submit', async t => {
  const { base, post, calls } = await start(t);
  const health = await fetch(base + '/health', { headers: { Origin: origin } });
  assert.equal(health.headers.get('access-control-allow-origin'), origin);
  assert.deepEqual(await health.json(), { ok: true });
  assert.equal((await fetch(base + '/contact', { headers: { Origin: origin } })).status, 405);
  assert.equal((await post(note, { 'Content-Type': 'text/plain' })).status, 415);
  for (const site of [origin, 'https://www.marklinsey.com']) {
    const response = await fetch(base + '/contact', {
      method: 'OPTIONS',
      headers: { Origin: site, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), site);
    assert.match(response.headers.get('access-control-allow-methods'), /POST/);
    assert.match(response.headers.get('access-control-allow-headers'), /content-type/i);
  }
  const denied = await post(note, { Origin: 'https://marklinsey.com.evil.example' });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  assert.equal(calls.length, 0);
});

test('sends exactly one note to Mark with the visitor as Reply-To', async t => {
  const { calls, post } = await start(t);
  const response = await post({ ...note, from: 'spoof@example.org', to: 'victim@example.org' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(calls.length, 1);
  const [request] = calls;
  assert.equal(request.url, 'https://api.resend.com/emails');
  assert.equal(request.method, 'POST');
  assert.equal(new Headers(request.headers).get('authorization'), 'Bearer test-key');
  const mail = JSON.parse(request.body);
  assert.equal(mail.from, 'TsukiLand <contact@marklinsey.com>');
  assert.deepEqual(mail.to, ['hello@marklinsey.com']);
  assert.equal(mail.reply_to, note.email);
  assert.ok(mail.subject.includes(note.name));
  assert.ok(mail.text.includes(note.message));
});

test('rejects invalid notes and a filled honeypot without sending', async t => {
  const { calls, post } = await start(t);
  for (const bad of ['{', { name: ' ' }, { email: 'a@b.co\r\nBcc: x@y.co' }, { message: ' ' }, { stamp_code: 'spam' }]) {
    const response = await post(typeof bad === 'string' ? bad : { ...note, ...bad });
    assert.equal(response.status, 400, JSON.stringify(bad));
    assert.equal((await response.json()).ok, false);
  }
  assert.equal(calls.length, 0);
});

test('limits request bytes independently of field lengths', async t => {
  const { calls, post } = await start(t);
  assert.equal((await post({ ...note, extra: '月'.repeat(5500) })).status, 413);
  assert.equal(calls.length, 0);
});

test('limits the sixth POST from one visitor without blocking another', async t => {
  const { calls, post } = await start(t);
  for (let i = 0; i < 5; i++) assert.equal((await post()).status, 200);
  assert.equal((await post()).status, 429);
  assert.equal(calls.length, 5);
  assert.equal((await post(note, { 'CF-Connecting-IP': '203.0.113.9' })).status, 200);
  assert.equal(calls.length, 6);
});

test('requires a Resend message ID and keeps provider failures private', async t => {
  const failures = [
    () => new Response('private detail', { status: 403 }),
    () => { throw new Error('private detail'); },
    () => new Response('<html>private detail</html>'),
    () => Response.json({}),
    () => Response.json({ id: '' }),
  ];
  for (const fail of failures) {
    const { post } = await start(t, fail);
    const response = await post();
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    const body = await response.json();
    assert.equal(body.ok, false);
    assert.doesNotMatch(body.error, /private detail|test-key/);
  }
});

test('a pending body cannot bypass the shared send limit', async t => {
  const { server, post, base, calls } = await start(t);
  for (let i = 0; i < 19; i++) {
    assert.equal((await post(note, { 'CF-Connecting-IP': '192.0.2.' + i })).status, 200);
  }
  const started = once(server, 'request');
  const pending = request(base + '/contact', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
  });
  pending.flushHeaders();
  await started;
  const last = await post(note, { 'CF-Connecting-IP': '192.0.2.20' });
  const done = once(pending, 'response');
  pending.end(JSON.stringify(note));
  assert.equal(last.status, 200);
  assert.equal((await done)[0].statusCode, 429);
  assert.equal(calls.length, 20);
});

test('the daily cap spans minutes and resets the next day', async t => {
  const { post, calls } = await start(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  for (let i = 0; i < 50; i++) {
    now += 60000;
    assert.equal((await post()).status, 200);
  }
  now += 60000;
  assert.equal((await post()).status, 429);
  assert.equal(calls.length, 50);
  now += 86400000;
  assert.equal((await post()).status, 200);
});

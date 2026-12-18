import { createServer } from 'node:http';

const origins = new Set(['https://marklinsey.com', 'https://www.marklinsey.com']);
const maxBytes = 16 * 1024;
const deliveryError = 'Could not confirm delivery. Please try again or email Mark directly.';

function validEmail(email) {
  // One bare reply address, never a display name or a list of recipients.
  const [local, domain] = email.split('@');
  return email.length <= 254 && local.length <= 64 && !local.startsWith('.') &&
    !local.endsWith('.') && !local.includes('..') &&
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+$/i.test(email) &&
    domain.includes('.') && domain.split('.').every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

async function deliver(apiKey, send, name, email, message) {
  const response = await send('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'TsukiLand <contact@marklinsey.com>',
      to: ['hello@marklinsey.com'],
      reply_to: email,
      subject: `Message from ${name} via TsukiLand`,
      text: `${message}\n\n---\nFrom: ${name} <${email}>\nSent via marklinsey.com/contact.html`,
    }),
    signal: AbortSignal.timeout(12000),
    redirect: 'error',
  });
  if (!response.ok) {
    console.error('Resend returned HTTP', response.status);
    return false;
  }
  const { id } = await response.json();
  if (typeof id !== 'string' || !id.trim()) return false;
  console.info('Resend accepted message', id);
  return true;
}

export function createContactServer(apiKey, send = fetch) {
  if (!apiKey) throw new Error('Missing Resend key');
  // One Render instance. Bound the map and cap total sends even across IPs.
  const attempts = new Map();
  let attemptsReset = 0;
  let minuteReset = 0;
  let dayReset = 0;
  let minuteSends = 0;
  let daySends = 0;

  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    const origin = req.headers.origin;
    if (origins.has(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
    function reply(status, error) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(error ? { ok: false, error } : { ok: true }));
    }

    if (req.url === '/health' && req.method === 'GET') return reply(200);
    if (req.url !== '/contact') return reply(404, 'Not found.');
    if (!origins.has(origin)) return reply(403, 'Origin not allowed.');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
      });
      return res.end();
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST, OPTIONS');
      return reply(405, 'Method not allowed.');
    }
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
      return reply(415, 'Expected a JSON request.');
    }

    if (Date.now() >= attemptsReset) {
      attemptsReset = Date.now() + 60000;
      attempts.clear();
    }
    const ip = req.headers['cf-connecting-ip'] || req.socket.remoteAddress;
    const count = attempts.get(ip) || 0;
    if (count >= 5 || attempts.size >= 1000) {
      res.setHeader('Retry-After', '60');
      return reply(429, 'Too many requests. Please wait a minute and try again.');
    }
    attempts.set(ip, count + 1);

    let data;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBytes) return reply(413, 'Message is too large.');
        chunks.push(chunk);
      }
      data = JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      return reply(400, 'Invalid request.');
    }
    if (data?.stamp_code || ![data?.name, data?.email, data?.message].every(v => typeof v === 'string')) {
      return reply(400, 'Please check the form fields.');
    }
    const name = data.name.trim();
    const email = data.email.trim();
    const message = data.message.trim();
    if (!name || name.length > 80 || /[\x00-\x1f\x7f\u2028\u2029]/.test(name)) {
      return reply(400, 'Please enter your name (80 characters max).');
    }
    if (!validEmail(email)) return reply(400, 'Please enter a valid email address.');
    if (!message || message.length > 2000) {
      return reply(400, 'Please write a message (2,000 characters max).');
    }

    // Reserve the slot after reading the body, with no await between check and increment.
    const now = Date.now();
    if (now >= minuteReset) {
      minuteReset = now + 60000;
      minuteSends = 0;
    }
    if (now >= dayReset) {
      dayReset = now + 86400000;
      daySends = 0;
    }
    if (minuteSends >= 20 || daySends >= 50) {
      return reply(429, 'Too many messages. Please email Mark directly.');
    }
    minuteSends++;
    daySends++;
    try {
      if (await deliver(apiKey, send, name, email, message)) return reply(200);
    } catch {
      console.error('Could not confirm acceptance by Resend.');
    }
    return reply(502, deliveryError);
  });
}

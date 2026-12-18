const letter = document.querySelector('#letter');
const message = letter.elements.message;
const button = letter.querySelector('button');
const label = button.querySelector('.send-label');
const statusLine = document.querySelector('#form-status');
const fallback = document.querySelector('#mail-fallback');
const endpoint = letter.dataset.endpoint;
const health = new URL('/health', endpoint);

function setStatus(state, text) {
  statusLine.dataset.state = state;
  statusLine.textContent = text;
  fallback.hidden = state !== 'error';
}

// Render can sleep between visitors. Retry only the health check, never the email.
async function ready() {
  const signal = AbortSignal.timeout(90000);
  while (!signal.aborted) {
    try {
      const response = await fetch(health, { credentials: 'omit', signal });
      if (response.ok && (await response.json()).ok === true) return true;
    } catch {
      if (!navigator.onLine) return false;
      // A waking service can return a loading page without CORS headers.
    }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  return false;
}

letter.addEventListener('input', () => {
  message.setCustomValidity('');
  setStatus('', '');
});

letter.addEventListener('submit', async event => {
  event.preventDefault();
  if (button.disabled) return;
  if (!message.value.trim()) {
    message.setCustomValidity('Please write a message.');
    message.reportValidity();
    return;
  }

  const fields = Object.fromEntries(new FormData(letter));
  button.disabled = true;
  label.textContent = 'Sending…';
  const inputs = letter.querySelectorAll('input, textarea');
  for (const field of inputs) field.readOnly = true;
  setStatus('waiting', 'Sending your message…');
  const waiting = setTimeout(() => {
    setStatus('waiting', 'Waking up the post office. This can take a minute…');
  }, 2500);
  try {
    if (!await ready()) {
      setStatus('error', 'Could not connect. Please try again.');
      return;
    }
    clearTimeout(waiting);
    setStatus('waiting', 'Sending your message…');
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      body: JSON.stringify(fields),
      signal: AbortSignal.timeout(20000),
    });
    const data = await response.json();
    if (response.ok && data.ok === true) {
      letter.reset();
      setStatus('sent', 'Message sent. Thanks for writing!');
    } else {
      setStatus('error', data.error || 'Could not confirm delivery.');
    }
  } catch {
    setStatus('error', 'Could not confirm delivery. Your message is still here.');
  } finally {
    clearTimeout(waiting);
    for (const field of inputs) field.readOnly = false;
    button.disabled = false;
    label.textContent = 'Send message';
  }
});

if (['https://marklinsey.com', 'https://www.marklinsey.com'].includes(location.origin)) {
  letter.hidden = false;
  // Start waking the service while the visitor writes.
  letter.addEventListener('focusin', () => {
    fetch(health, { credentials: 'omit' }).catch(() => {});
  }, { once: true });
} else {
  document.querySelector('#local-fallback').hidden = false;
}

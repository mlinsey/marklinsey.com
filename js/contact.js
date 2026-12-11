// GitHub Pages serves static files. Keep the draft on the visitor's device.
const letter = document.querySelector('#letter');
const message = letter.elements.message;
message.addEventListener('input', () => message.setCustomValidity(''));
letter.addEventListener('submit', event => {
  event.preventDefault();
  if (!message.value.trim()) {
    message.setCustomValidity('Please write a message.');
    message.reportValidity();
    return;
  }
  const { name, email } = letter.elements;
  const sender = name.value.trim();
  const subject = encodeURIComponent(`Hello from ${sender} via TsukiLand`);
  const body = encodeURIComponent(`${message.value.trim()}\n\n${sender}\n${email.value}`.replaceAll('\n', '\r\n'));
  const address = document.querySelector('#email');
  document.querySelector('#draft-status').textContent =
    `If your email app didn’t open, copy your message and email ${address.textContent} directly.`;
  window.location.href = `${address.href}?subject=${subject}&body=${body}`;
});
letter.hidden = false;

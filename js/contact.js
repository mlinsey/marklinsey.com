// GitHub Pages serves static files. Keep the draft on the visitor's device.
const letter = document.querySelector('#letter');
const message = letter.elements.message;
const statusLine = document.querySelector('#draft-status');
const fullNote = document.querySelector('#full-note');
letter.addEventListener('input', () => {
  message.setCustomValidity('');
  statusLine.textContent = '';
  fullNote.hidden = true;
});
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
  const note = `${message.value.trim()}\n\n${sender}\n${email.value}`;
  const body = encodeURIComponent(note.replaceAll('\n', '\r\n'));
  const address = document.querySelector('#email');
  const draft = `${address.href}?subject=${subject}&body=${body}`;
  // Some mail apps cut URLs off around 2,000 characters, including percent escapes.
  if (draft.length > 1900) {
    statusLine.textContent = 'This note is too long for an email link. Copy the full message below and paste it into an email to Mark.';
    fullNote.hidden = false;
    const copy = fullNote.querySelector('textarea');
    copy.value = note;
    copy.focus();
    copy.select();
    return;
  }
  statusLine.textContent = `If your email app didn’t open, copy your message and email ${address.textContent} directly.`;
  window.location.href = draft;
});
letter.hidden = false;

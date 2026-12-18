import { readFileSync } from 'node:fs';
import { createContactServer } from './contact.mjs';

const apiKey = readFileSync('/etc/secrets/resend_key', 'utf8').trim();
createContactServer(apiKey).listen(Number(process.env.PORT), '0.0.0.0');

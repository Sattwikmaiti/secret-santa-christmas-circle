import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { createClient } from '@supabase/supabase-js';
import { createSingleCircleAssignments } from '../lib/draw.js';

const EXPECTED_PARTICIPANTS = 19;
const here = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.join(here, '..');
const people = JSON.parse(fs.readFileSync(path.join(backendDir, 'participants.json'), 'utf8'));

if (people.length !== EXPECTED_PARTICIPANTS) {
  throw new Error(`Expected exactly ${EXPECTED_PARTICIPANTS} participants; found ${people.length}.`);
}
for (const [i, person] of people.entries()) {
  if (!person.name?.trim() || !person.email?.trim() || person.email.includes('replace-with')) {
    throw new Error(`Please complete participant #${i + 1} in participants.json.`);
  }
}

const normalizedEmails = people.map((person) => person.email.trim().toLowerCase());
if (new Set(normalizedEmails).size !== EXPECTED_PARTICIPANTS) {
  throw new Error('Participant emails must be unique.');
}
const normalizedNames = people.map((person) => person.name.trim().toLowerCase());
if (new Set(normalizedNames).size !== EXPECTED_PARTICIPANTS) {
  throw new Error('Participant names must be unique.');
}

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env first.');
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

function parseCsvRow(line) {
  const fields = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      fields.push(value);
      value = '';
    } else {
      value += char;
    }
  }
  fields.push(value);
  if (quoted) throw new Error('credentials.csv contains an unterminated quoted field.');
  return fields;
}

function readExistingPasscodes(filePath) {
  if (!fs.existsSync(filePath)) return new Map();
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean);
  if (!lines.length) return new Map();
  const header = parseCsvRow(lines[0]).map((field) => field.trim().toLowerCase());
  const emailIndex = header.indexOf('email');
  const passcodeIndex = header.indexOf('passcode');
  if (emailIndex < 0 || passcodeIndex < 0) {
    throw new Error('credentials.csv must contain Email and Passcode columns.');
  }

  const passcodes = new Map();
  for (const line of lines.slice(1)) {
    const fields = parseCsvRow(line);
    const email = String(fields[emailIndex] || '').trim().toLowerCase();
    const passcode = String(fields[passcodeIndex] || '').trim().toUpperCase();
    if (!email) continue;
    if (!/^[0-9A-F]{6}$/.test(passcode)) {
      throw new Error(`credentials.csv has an invalid passcode for ${email}.`);
    }
    if (passcodes.has(email)) throw new Error(`credentials.csv contains duplicate email ${email}.`);
    passcodes.set(email, passcode);
  }
  return passcodes;
}

function newPasscode() {
  const alphabet = '0123456789ABCDEF';
  return Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

function csvEscape(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function validatePersistedCircle(rows) {
  if (rows.length !== EXPECTED_PARTICIPANTS) {
    throw new Error(`Expected ${EXPECTED_PARTICIPANTS} saved participants, found ${rows.length}.`);
  }
  const byId = new Map(rows.map((row) => [row.id, row]));
  const recipients = rows.map((row) => row.assigned_to);
  if (recipients.some((id) => !id || !byId.has(id))) {
    throw new Error('The saved draw contains a missing or invalid recipient.');
  }
  if (new Set(recipients).size !== EXPECTED_PARTICIPANTS) {
    throw new Error('The saved draw assigns a recipient more than once.');
  }
  if (rows.some((row) => row.id === row.assigned_to)) {
    throw new Error('The saved draw contains a self-assignment.');
  }

  const startId = rows[0].id;
  const visited = new Set();
  let currentId = startId;
  while (!visited.has(currentId)) {
    visited.add(currentId);
    currentId = byId.get(currentId)?.assigned_to;
    if (!currentId) throw new Error('The saved draw is not a complete circle.');
  }
  if (currentId !== startId || visited.size !== EXPECTED_PARTICIPANTS) {
    throw new Error('The saved draw contains more than one smaller circle.');
  }
}

// Refuse to add a second draw on top of the previous 20-person draw.
const { count: existingCount, error: countError } = await supabase
  .from('participants')
  .select('id', { count: 'exact', head: true });
if (countError) throw new Error(`Could not inspect public.participants: ${countError.message}. If you just dropped the table, run backend/schema.sql in Supabase SQL Editor, then retry.`);
if ((existingCount || 0) !== 0) {
  throw new Error(
    `The participants table already contains ${existingCount} rows. Run backend/reset.sql in Supabase SQL Editor first, then run npm run seed.`
  );
}

// Preserve passcodes for participants who remain; generate a new one for new participants.
const credentialsPath = path.join(backendDir, 'credentials.csv');
const previousPasscodes = readExistingPasscodes(credentialsPath);
const passcodes = new Map(normalizedEmails.map((email) => [email, previousPasscodes.get(email) || newPasscode()]));
const credentialsCsv = [
  'Name,Email,Passcode',
  ...people.map((person) => `${csvEscape(person.name.trim())},${csvEscape(person.email.trim().toLowerCase())},${passcodes.get(person.email.trim().toLowerCase())}`)
].join('\n') + '\n';
fs.writeFileSync(credentialsPath, credentialsCsv, { mode: 0o600 });

const rows = await Promise.all(people.map(async (person) => ({
  name: person.name.trim(),
  email: person.email.trim().toLowerCase(),
  passcode_hash: await bcrypt.hash(passcodes.get(person.email.trim().toLowerCase()), 12)
})));

const { data: inserted, error: insertError } = await supabase
  .from('participants')
  .insert(rows)
  .select('id,email');
if (insertError) throw new Error(`Insert failed: ${insertError.message}. If rows were partially created, run backend/reset.sql and seed again.`);
if (!inserted || inserted.length !== EXPECTED_PARTICIPANTS) {
  throw new Error(`Expected ${EXPECTED_PARTICIPANTS} inserted rows, received ${inserted?.length || 0}. Run backend/reset.sql and seed again.`);
}

const idByEmail = new Map(inserted.map((row) => [row.email.toLowerCase(), row.id]));
const assignments = createSingleCircleAssignments(people);
for (const [giverEmail, recipientEmail] of assignments) {
  const giverId = idByEmail.get(giverEmail);
  const recipientId = idByEmail.get(recipientEmail);
  if (!giverId || !recipientId || giverId === recipientId) {
    throw new Error('Generated an invalid Secret Santa assignment. Run backend/reset.sql and seed again.');
  }
  const { error: updateError } = await supabase
    .from('participants')
    .update({ assigned_to: recipientId })
    .eq('id', giverId);
  if (updateError) throw new Error(`Could not save an assignment: ${updateError.message}. Run backend/reset.sql and seed again.`);
}

const { data: savedRows, error: verifyError } = await supabase
  .from('participants')
  .select('id,assigned_to');
if (verifyError) throw new Error(`Could not verify the saved draw: ${verifyError.message}`);
validatePersistedCircle(savedRows || []);

console.log(`SUCCESS: created and verified one randomized ${EXPECTED_PARTICIPANTS}-person Secret Santa circle.`);
console.log(`Private credentials file created: ${credentialsPath}`);
console.log('Existing participant passcodes were preserved where available; the new participant received a new passcode.');
console.log('Share each participant only their own passcode. Keep credentials.csv private.');

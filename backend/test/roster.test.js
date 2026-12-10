import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const roster = JSON.parse(fs.readFileSync(path.join(here, '..', 'participants.json'), 'utf8'));

test('roster contains exactly the intended 19 participants', () => {
  assert.equal(roster.length, 19);
  const emails = roster.map((person) => person.email.trim().toLowerCase());
  const names = roster.map((person) => person.name.trim().toLowerCase());
  assert.equal(new Set(emails).size, 19);
  assert.equal(new Set(names).size, 19);
  assert.ok(roster.some((person) => person.name === 'Sandeep Rawat' && person.email.toLowerCase() === 'sandeep.rawat@amdocs.com'));
  assert.ok(!roster.some((person) => /vaibhav wakade|ankit shah/i.test(person.name)));
});

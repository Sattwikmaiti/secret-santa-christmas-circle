import test from 'node:test';
import assert from 'node:assert/strict';
import { createSingleCircleAssignments } from '../lib/draw.js';

const people = Array.from({ length: 19 }, (_, index) => ({
  name: `Participant ${index + 1}`,
  email: `person${index + 1}@example.com`
}));

test('creates one complete 19-person circle with no self-assignment or duplicate recipient', () => {
  let calls = 0;
  const assignments = createSingleCircleAssignments(people, (max) => (calls++ * 7 + 3) % max);
  const emails = people.map((person) => person.email);

  assert.equal(assignments.size, 19);
  assert.equal(calls, 18, 'Fisher-Yates should draw once for each position except the first');
  assert.deepEqual([...assignments.keys()].sort(), [...emails].sort());
  assert.deepEqual([...assignments.values()].sort(), [...emails].sort());
  for (const [giver, recipient] of assignments) {
    assert.notEqual(giver, recipient);
  }

  const start = emails[0];
  const visited = new Set();
  let current = start;
  while (!visited.has(current)) {
    visited.add(current);
    current = assignments.get(current);
  }
  assert.equal(current, start, 'the assignment path should return to its starting participant');
  assert.equal(visited.size, 19, 'all participants should belong to the same circle');
});

test('rejects duplicate participant emails', () => {
  assert.throws(
    () => createSingleCircleAssignments([
      { email: 'same@example.com' },
      { email: 'SAME@example.com' }
    ]),
    /emails must be unique/
  );
});

test('rejects a roster with fewer than two participants', () => {
  assert.throws(
    () => createSingleCircleAssignments([{ email: 'one@example.com' }]),
    /At least two participants/
  );
});

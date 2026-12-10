import { randomInt } from 'node:crypto';

/**
 * Create one complete Secret Santa cycle. Every participant gives to the next
 * person in a cryptographically shuffled order, with the final person assigned
 * to the first. This guarantees one giver and one recipient per person, no
 * self-assignment, and one connected circle rather than several smaller loops.
 *
 * randomIndex is injectable for deterministic tests; production uses crypto.randomInt.
 */
export function createSingleCircleAssignments(people, randomIndex = randomInt) {
  if (!Array.isArray(people) || people.length < 2) {
    throw new Error('At least two participants are required to create a Secret Santa circle.');
  }

  const emails = people.map((person) => String(person.email || '').trim().toLowerCase());
  if (emails.some((email) => !email)) {
    throw new Error('Every participant must have a valid email address.');
  }
  if (new Set(emails).size !== emails.length) {
    throw new Error('Participant emails must be unique.');
  }

  const shuffled = [...emails];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    if (!Number.isInteger(j) || j < 0 || j > i) {
      throw new Error('The random index function returned an invalid value.');
    }
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const assignments = new Map();
  for (let i = 0; i < shuffled.length; i += 1) {
    assignments.set(shuffled[i], shuffled[(i + 1) % shuffled.length]);
  }
  return assignments;
}

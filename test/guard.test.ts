import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertGrounded, feedbackFor, generateGrounded, UnsupportedNumbersError, checkAnswer } from '../src/index.js';

const sources = { activeUsers: 5120, churn: 0.031 };

describe('assertGrounded', () => {
  it('returns the result when every number is grounded', () => {
    assert.equal(assertGrounded('We have 5,120 active users.', sources).ok, true);
  });

  it('throws with the offending numbers', () => {
    assert.throws(
      () => assertGrounded('We have 6,000 active users.', sources),
      (err: unknown) => err instanceof UnsupportedNumbersError && err.message.includes('"6,000"'),
    );
  });
});

describe('feedbackFor', () => {
  it('lists the unsupported numbers for the model', () => {
    const text = feedbackFor(checkAnswer('Churn is 4% across 5,120 users', sources));
    assert.match(text, /"4%"/);
    assert.doesNotMatch(text, /5,120/);
  });
});

describe('generateGrounded', () => {
  it('retries with feedback until the answer is grounded', async () => {
    const answers = ['Churn is 4%.', 'Churn is 3.1% across 5,120 users.'];
    const seen: Array<string | undefined> = [];
    const out = await generateGrounded({
      sources,
      generate: async ({ attempt, feedback }) => {
        seen.push(feedback);
        return answers[attempt - 1];
      },
    });
    assert.equal(out.attempts, 2);
    assert.equal(out.answer, answers[1]);
    assert.equal(seen[0], undefined);
    assert.match(seen[1] ?? '', /"4%"/);
  });

  it('passes the rejected answer back to the generator', async () => {
    let previous: string | undefined;
    await generateGrounded({
      sources,
      generate: async (a) => {
        if (a.attempt === 2) previous = a.previous;
        return a.attempt === 1 ? 'We have 9 users' : 'We have 5,120 users';
      },
    });
    assert.equal(previous, 'We have 9 users');
  });

  it('gives up after maxAttempts', async () => {
    let calls = 0;
    await assert.rejects(
      generateGrounded({
        sources,
        maxAttempts: 2,
        generate: async () => {
          calls++;
          return 'Churn doubled to 6.2%.';
        },
      }),
      UnsupportedNumbersError,
    );
    assert.equal(calls, 2);
  });

  it('re-reads sources given as a function', async () => {
    const live: Record<string, number> = {};
    const out = await generateGrounded({
      sources: () => live,
      generate: async ({ attempt }) => {
        if (attempt === 2) live.total = 77; // a tool call between attempts added data
        return 'The total is 77.';
      },
    });
    assert.equal(out.attempts, 2);
  });
});

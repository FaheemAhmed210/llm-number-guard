import { checkAnswer, type CheckOptions, type CheckResult } from './check.js';

export class UnsupportedNumbersError extends Error {
  readonly result: CheckResult;
  constructor(result: CheckResult) {
    const list = result.unsupported.map((n) => `"${n.raw}"`).join(', ');
    super(`Answer contains numbers not found in the sources: ${list}`);
    this.name = 'UnsupportedNumbersError';
    this.result = result;
  }
}

/** Throws UnsupportedNumbersError when the answer states a number the sources do not contain. */
export function assertGrounded(answer: string, sources: unknown, options?: CheckOptions): CheckResult {
  const result = checkAnswer(answer, sources, options);
  if (!result.ok) throw new UnsupportedNumbersError(result);
  return result;
}

/** A short instruction for the model, listing the numbers it must not use. */
export function feedbackFor(result: CheckResult): string {
  const list = result.unsupported.map((n) => `"${n.raw}"`).join(', ');
  return (
    `Your answer contained numbers that are not in the tool results: ${list}. ` +
    'Use only figures returned by the tools, exactly as returned or rounded. ' +
    'If a figure you need is missing, call a tool to get it or say it is not available. Rewrite the answer.'
  );
}

export interface GenerateAttempt {
  /** 1 for the first try. */
  attempt: number;
  /** Set from the second try on: what was wrong with the previous answer. */
  feedback?: string;
  /** The previous, rejected answer. */
  previous?: string;
}

export interface GroundedOptions {
  /** Calls your model. Receives feedback after a rejected answer. */
  generate: (attempt: GenerateAttempt) => Promise<string>;
  /** Tool results the answer must be grounded in. A function is re-read on every attempt. */
  sources: unknown | (() => unknown);
  /** Total tries, including the first. Default 3. */
  maxAttempts?: number;
  check?: CheckOptions;
}

export interface GroundedAnswer {
  answer: string;
  attempts: number;
  result: CheckResult;
}

/**
 * Asks the model for an answer, checks its numbers, and retries with feedback
 * until every number is grounded or the attempts run out.
 */
export async function generateGrounded(options: GroundedOptions): Promise<GroundedAnswer> {
  const { generate, sources, maxAttempts = 3, check } = options;
  let feedback: string | undefined;
  let previous: string | undefined;
  let last: CheckResult | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const answer = await generate({ attempt, feedback, previous });
    const data = typeof sources === 'function' ? (sources as () => unknown)() : sources;
    last = checkAnswer(answer, data, check);
    if (last.ok) return { answer, attempts: attempt, result: last };
    feedback = feedbackFor(last);
    previous = answer;
  }
  throw new UnsupportedNumbersError(last!);
}

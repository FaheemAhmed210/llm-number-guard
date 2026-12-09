import { collectNumbers } from './collect.js';
import { extractNumbers, isListMarker, type ExtractedNumber } from './extract.js';

export interface CheckOptions {
  /**
   * Accept a number when it is within this relative distance of a source value,
   * on top of rounding-aware matching. 0.01 means 1%. Default 0 (strict).
   */
  relativeTolerance?: number;
  /** Skip "1." / "2)" at the start of a line. Default true. */
  ignoreListMarkers?: boolean;
  /** Skip four-digit years 1900 to 2100 written without decimals or units. Default false. */
  ignoreYears?: boolean;
  /** Extra values the answer may always use, such as 100, 12 (months) or 7 (days). */
  allow?: number[];
  /** Custom rule: return true to skip a number entirely. */
  ignore?: (n: ExtractedNumber, answer: string) => boolean;
}

export interface NumberVerdict extends ExtractedNumber {
  supported: boolean;
  /** Why the number passed: the source value it matched, or the rule that skipped it. */
  reason: string;
}

export interface CheckResult {
  ok: boolean;
  numbers: NumberVerdict[];
  unsupported: NumberVerdict[];
}

const EPS = 1e-9;

function roundTo(x: number, decimals: number): number {
  const p = 10 ** decimals;
  return Math.round((x + Math.sign(x) * Number.EPSILON) * p) / p;
}

/**
 * Does the figure as written match `source` once the source is shown in the
 * same unit and rounded to the same number of decimals?
 * "1.2M" matches 1_234_567, "1,235" matches 1234.6, "1.20M" does not match 1_234_567.
 */
function matchesDisplayed(n: ExtractedNumber, source: number): boolean {
  const candidates = n.unit === '%' ? [source, source * 100] : [source];
  return candidates.some((s) => {
    const shown = roundTo(s / n.scale, n.decimals);
    return Math.abs(shown - n.mantissa) <= EPS * Math.max(1, Math.abs(n.mantissa));
  });
}

function withinTolerance(n: ExtractedNumber, source: number, tol: number): boolean {
  if (tol <= 0) return false;
  const candidates = n.unit === '%' ? [source, source * 100] : [source];
  return candidates.some((s) => Math.abs(n.value - s) <= tol * Math.max(Math.abs(s), EPS));
}

/**
 * Checks every number in an LLM answer against the numbers in the tool results
 * the answer was built from. A number that cannot be traced back to a source is
 * reported as unsupported: the model invented it, or did arithmetic it was not
 * asked to do.
 */
export function checkAnswer(answer: string, sources: unknown, options: CheckOptions = {}): CheckResult {
  const { relativeTolerance = 0, ignoreListMarkers = true, ignoreYears = false, allow = [], ignore } = options;
  const pool = [...collectNumbers(sources), ...allow];

  const numbers = extractNumbers(answer).map((n): NumberVerdict => {
    if (ignore?.(n, answer)) return { ...n, supported: true, reason: 'ignored by custom rule' };
    if (ignoreListMarkers && isListMarker(answer, n)) return { ...n, supported: true, reason: 'list marker' };
    if (ignoreYears && n.unit === null && n.decimals === 0 && n.mantissa >= 1900 && n.mantissa <= 2100) {
      return { ...n, supported: true, reason: 'year' };
    }
    const hit = pool.find((s) => matchesDisplayed(n, s)) ?? pool.find((s) => withinTolerance(n, s, relativeTolerance));
    return hit === undefined
      ? { ...n, supported: false, reason: 'not found in sources' }
      : { ...n, supported: true, reason: `matches ${hit}` };
  });

  const unsupported = numbers.filter((n) => !n.supported);
  return { ok: unsupported.length === 0, numbers, unsupported };
}

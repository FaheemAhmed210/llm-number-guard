import { extractNumbers } from './extract.js';

/**
 * Walks any JSON-like value (tool results, database rows, API responses) and
 * returns every number it holds, including numbers written inside strings
 * such as "Revenue: $1,204.50" or "12.5%".
 */
export function collectNumbers(input: unknown, out: number[] = [], seen = new WeakSet<object>()): number[] {
  if (input === null || input === undefined) return out;

  switch (typeof input) {
    case 'number':
      if (Number.isFinite(input)) out.push(input);
      return out;
    case 'bigint':
      out.push(Number(input));
      return out;
    case 'string':
      for (const n of extractNumbers(input)) out.push(n.value);
      return out;
    case 'object': {
      if (seen.has(input)) return out;
      seen.add(input);
      if (input instanceof Date) {
        out.push(input.getUTCFullYear(), input.getUTCMonth() + 1, input.getUTCDate());
        return out;
      }
      const values = Array.isArray(input) ? input : Object.values(input as Record<string, unknown>);
      for (const v of values) collectNumbers(v, out, seen);
      return out;
    }
    default:
      return out;
  }
}

/**
 * Finds the numbers a person would read in a piece of text:
 * "1,234.5", "12%", "$4.2M", "3 billion", "-7".
 *
 * Identifiers such as "v2", "H100", "B2B" or "3.5x" are not numbers here.
 */

export type Unit = '%' | 'k' | 'm' | 'b' | null;

export interface ExtractedNumber {
  /** The text exactly as it appeared, e.g. "$4.2M". */
  raw: string;
  /** The figure as written, before any unit scale: 4.2 for "$4.2M". */
  mantissa: number;
  /** Decimal places shown in the text: 1 for "4.2". Used for rounding-aware matching. */
  decimals: number;
  /** Unit suffix, if any. "%" keeps the percent number (12.5 for "12.5%"). */
  unit: Unit;
  /** Multiplier the unit implies: 1e6 for "M". 1 for "%" and for plain numbers. */
  scale: number;
  /** mantissa * scale: 4_200_000 for "$4.2M", 12.5 for "12.5%". */
  value: number;
  /** Offset of `raw` in the source text. */
  index: number;
}

const SCALE: Record<Exclude<Unit, null | '%'>, number> = { k: 1e3, m: 1e6, b: 1e9 };

// (?<![\w.])   not glued to a word or a decimal point on the left
// [-−]?        optional sign (ASCII hyphen or unicode minus)
// [$€£]?       optional currency symbol
// digits       1,234,567 or 1234567, then optional .decimals
// unit         attached suffix (12%, 4.2M, 3bn, 5k) or a spaced word (3 million, 12 percent)
// (?![\w]|\.\d) not glued to a word or more digits on the right
const NUMBER_RE =
  /(?<![\w.])([-−])?([$€£])?\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?:(%|bn|[kKmMbB])|\s(percent|thousand|million|billion)\b)?(?![\w]|\.\d)/g;

function unitOf(suffix: string | undefined, word: string | undefined): Unit {
  const s = (suffix ?? word ?? '').toLowerCase();
  if (!s) return null;
  if (s === '%' || s === 'percent') return '%';
  if (s === 'k' || s === 'thousand') return 'k';
  if (s === 'm' || s === 'million') return 'm';
  if (s === 'b' || s === 'bn' || s === 'billion') return 'b';
  return null;
}

export function extractNumbers(text: string): ExtractedNumber[] {
  const out: ExtractedNumber[] = [];
  for (const m of text.matchAll(NUMBER_RE)) {
    const [raw, sign, , intPart, decPart, suffix, word] = m;
    const unit = unitOf(suffix, word);
    const scale = unit && unit !== '%' ? SCALE[unit] : 1;
    const magnitude = Number(intPart.replace(/,/g, '') + (decPart ? `.${decPart}` : ''));
    const mantissa = sign ? -magnitude : magnitude;
    out.push({
      raw: raw.trim(),
      mantissa,
      decimals: decPart ? decPart.length : 0,
      unit,
      scale,
      value: mantissa * scale,
      index: (m.index ?? 0) + (raw.length - raw.trimStart().length),
    });
  }
  return out;
}

/**
 * True when the number sits at the start of a line and is followed by "." or ")"
 * and a space, as in "1. First point" or "2) Second point".
 */
export function isListMarker(text: string, n: ExtractedNumber): boolean {
  if (n.unit !== null || n.decimals !== 0) return false;
  const lineStart = text.lastIndexOf('\n', n.index - 1) + 1;
  if (text.slice(lineStart, n.index).trim() !== '') return false;
  const after = text.slice(n.index + n.raw.length, n.index + n.raw.length + 2);
  return /^[.)]\s/.test(after) || /^[.)]$/.test(after);
}

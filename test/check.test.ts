import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkAnswer, collectNumbers } from '../src/index.js';

const toolResult = {
  period: 'Q3',
  revenue: 1_234_567,
  orders: 842,
  refundRate: 0.125,
  topRegion: { name: 'North', share: '38.4%' },
  rows: [
    { sku: 'A-17', units: 120, price: 19.99 },
    { sku: 'B-02', units: 75, price: 42.5 },
  ],
};

describe('collectNumbers', () => {
  it('finds numbers in nested objects, arrays and strings', () => {
    const found = collectNumbers(toolResult);
    for (const n of [1_234_567, 842, 0.125, 38.4, 120, 19.99, 75, 42.5]) assert.ok(found.includes(n), `missing ${n}`);
  });

  it('survives circular references', () => {
    const a: Record<string, unknown> = { x: 1 };
    a.self = a;
    assert.deepEqual(collectNumbers(a), [1]);
  });
});

describe('checkAnswer', () => {
  it('passes an answer whose numbers all come from the tools', () => {
    const r = checkAnswer('Q3 revenue was 1,234,567 from 842 orders.', toolResult);
    assert.equal(r.ok, true);
  });

  it('flags a number the model invented', () => {
    const r = checkAnswer('Revenue was 1,234,567, up 18% on Q2.', toolResult);
    assert.equal(r.ok, false);
    assert.deepEqual(r.unsupported.map((n) => n.raw), ['18%']);
  });

  it('flags arithmetic the model did on its own', () => {
    // 120 * 19.99 = 2398.8 is never returned by a tool
    const r = checkAnswer('SKU A-17 earned 2,398.80.', toolResult);
    assert.equal(r.ok, false);
  });

  it('accepts a value rounded to the precision shown', () => {
    assert.equal(checkAnswer('Revenue reached $1.2M.', toolResult).ok, true);
    assert.equal(checkAnswer('Revenue reached 1,235k.', toolResult).ok, true);
  });

  it('rejects false precision', () => {
    // 1_234_567 shown with two decimals in millions is 1.23M, not 1.20M
    assert.equal(checkAnswer('Revenue reached $1.20M.', toolResult).ok, false);
  });

  it('matches a percentage against a fraction', () => {
    assert.equal(checkAnswer('The refund rate is 12.5%.', toolResult).ok, true);
  });

  it('matches a percentage written inside a string', () => {
    assert.equal(checkAnswer('North holds 38.4% of sales.', toolResult).ok, true);
  });

  it('ignores numbered list markers by default', () => {
    const answer = '1. Revenue: 1,234,567\n2. Orders: 842';
    assert.equal(checkAnswer(answer, toolResult).ok, true);
    assert.equal(checkAnswer(answer, toolResult, { ignoreListMarkers: false }).ok, false);
  });

  it('can ignore years', () => {
    const answer = 'In 2026, revenue was 1,234,567.';
    assert.equal(checkAnswer(answer, toolResult).ok, false);
    assert.equal(checkAnswer(answer, toolResult, { ignoreYears: true }).ok, true);
  });

  it('accepts allowed constants', () => {
    assert.equal(checkAnswer('That is 842 orders in 7 days.', toolResult, { allow: [7] }).ok, true);
  });

  it('accepts near values within a relative tolerance', () => {
    const answer = 'Revenue was about 1,230,000.';
    assert.equal(checkAnswer(answer, toolResult).ok, false);
    assert.equal(checkAnswer(answer, toolResult, { relativeTolerance: 0.005 }).ok, true);
  });

  it('applies a custom ignore rule', () => {
    const r = checkAnswer('Ticket #4521: revenue 1,234,567.', toolResult, {
      ignore: (n, text) => text[n.index - 1] === '#',
    });
    assert.equal(r.ok, true);
  });

  it('handles negative values', () => {
    assert.equal(checkAnswer('Net change was -3.2%.', { delta: -0.032 }).ok, true);
    assert.equal(checkAnswer('Net change was 3.2%.', { delta: -0.032 }).ok, false);
  });

  it('passes an answer with no numbers at all', () => {
    assert.equal(checkAnswer('Sales were strongest in the North region.', toolResult).ok, true);
  });

  it('explains each verdict', () => {
    const r = checkAnswer('Orders: 842, returns: 9', toolResult);
    assert.equal(r.numbers[0].reason, 'matches 842');
    assert.equal(r.numbers[1].reason, 'not found in sources');
  });
});

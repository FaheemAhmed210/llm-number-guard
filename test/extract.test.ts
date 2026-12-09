import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractNumbers, isListMarker } from '../src/index.js';

const values = (text: string) => extractNumbers(text).map((n) => n.value);

describe('extractNumbers', () => {
  it('reads plain integers and decimals', () => {
    assert.deepEqual(values('We had 42 orders worth 1234.56 in total.'), [42, 1234.56]);
  });

  it('reads thousands separators', () => {
    assert.deepEqual(values('Revenue was 1,204,500 this year'), [1204500]);
  });

  it('reads negative numbers with a hyphen or a unicode minus', () => {
    assert.deepEqual(values('Change: -7 and −3.5'), [-7, -3.5]);
  });

  it('reads percentages and keeps the percent figure', () => {
    const [n] = extractNumbers('Growth was 12.5% this quarter');
    assert.equal(n.unit, '%');
    assert.equal(n.value, 12.5);
    assert.equal(n.decimals, 1);
  });

  it('reads the word percent', () => {
    assert.equal(extractNumbers('about 30 percent of users')[0].unit, '%');
  });

  it('scales k, M and bn suffixes', () => {
    assert.deepEqual(values('5k users, $4.2M raised, 3bn tokens'), [5000, 4_200_000, 3_000_000_000]);
  });

  it('scales spelled-out units', () => {
    assert.deepEqual(values('2 million rows and 1.5 billion events'), [2_000_000, 1_500_000_000]);
  });

  it('keeps currency in raw text', () => {
    const [n] = extractNumbers('It cost $1,250.00 last month');
    assert.equal(n.raw, '$1,250.00');
    assert.equal(n.value, 1250);
    assert.equal(n.decimals, 2);
  });

  it('ignores identifiers that contain digits', () => {
    assert.deepEqual(values('Use v2 of the H100 cluster for B2B, about 3.5x faster'), []);
  });

  it('reads both ends of a year range as positive numbers', () => {
    assert.deepEqual(values('From 2019-2020 sales rose'), [2019, 2020]);
  });

  it('stops at a sentence-ending period', () => {
    assert.deepEqual(values('The total is 42.'), [42]);
  });

  it('reports the offset of each number', () => {
    const text = 'a 10 b 200';
    for (const n of extractNumbers(text)) assert.equal(text.slice(n.index, n.index + n.raw.length), n.raw);
  });
});

describe('isListMarker', () => {
  it('detects numbered list markers at the start of a line', () => {
    const text = 'Summary:\n1. Revenue is up\n2) Costs are flat';
    const markers = extractNumbers(text).filter((n) => isListMarker(text, n));
    assert.deepEqual(markers.map((n) => n.value), [1, 2]);
  });

  it('does not treat numbers inside a sentence as markers', () => {
    const text = 'We sold 3. Then we sold 4.';
    assert.equal(extractNumbers(text).filter((n) => isListMarker(text, n)).length, 0);
  });
});

# llm-number-guard

[![CI](https://github.com/FaheemAhmed210/llm-number-guard/actions/workflows/ci.yml/badge.svg)](https://github.com/FaheemAhmed210/llm-number-guard/actions/workflows/ci.yml)
![Tests](https://img.shields.io/badge/tests-38%20passing-brightgreen)
![Dependencies](https://img.shields.io/badge/runtime%20deps-0-blue)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

**Stop LLM answers from inventing numbers.**

Language models are good at writing and unreliable at arithmetic. Put an LLM in front of business data and sooner or later it will say *"revenue grew 18%"* when no tool ever returned 18. `llm-number-guard` checks every number in a model's answer against the tool results the answer was built from, and rejects (or retries) answers that state a figure it can't trace back to a source.

- **Provider-agnostic.** Works with the Claude API, OpenAI or a local model. You pass in text and tool results.
- **Zero runtime dependencies**, TypeScript, ESM, Node 18+.
- **Rounding-aware.** `$1.2M` matches `1234567`; `1.20M` doesn't (false precision).
- **Understands real formats.** `1,234.56`, `12.5%`, `$4.2M`, `3bn`, `2 million`, `-7`, and fractions vs. percentages (`0.125` ↔ `12.5%`).
- **Retry loop included.** `generateGrounded()` feeds the model a precise correction and tries again.

## Why

I built a pattern like this in production for an LLM reporting service on the Claude API: a Q&A agent that answers through database-backed tools, where every figure is computed in tested code and **the model only phrases the answer**. The last line of defence was an automatic check that no number in the answer was made up. This repository is a clean, from-scratch, open-source version of that idea. It contains no client code or data.

## How it works

```mermaid
flowchart LR
  Q[User question] --> M[LLM]
  M -- tool calls --> T[(Tools / DB)]
  T -- results --> S[Source numbers]
  M -- draft answer --> X[Extract numbers]
  X --> C{Every number<br/>in sources?}
  S --> C
  C -- yes --> A[Answer to user]
  C -- no --> F[Feedback: these numbers<br/>are not in the tool results]
  F --> M
```

1. **Extract** every number a reader would see in the answer, with its unit and the decimals shown.
2. **Collect** every number in the tool results, walking nested JSON and numbers inside strings.
3. **Match** each answer number to a source value: shown in the same unit, rounded to the same decimals. Optionally use a relative tolerance.
4. **Decide.** Return a verdict per number, throw, or retry the model with feedback.

## Install

```bash
npm install github:FaheemAhmed210/llm-number-guard
```

It builds itself on install, so `dist/` doesn't need to be committed.

## Quick start

```ts
import { checkAnswer } from 'llm-number-guard';

const toolResult = { revenue: 1_234_567, orders: 842, refundRate: 0.125 };

checkAnswer('Revenue was $1.2M from 842 orders; refunds ran at 12.5%.', toolResult).ok;
// true

const r = checkAnswer('Revenue was $1.2M, up 18% on last quarter.', toolResult);
r.ok;                               // false
r.unsupported.map((n) => n.raw);    // ['18%']
```

### Retry until the answer is grounded

```ts
import { generateGrounded } from 'llm-number-guard';

const { answer, attempts } = await generateGrounded({
  sources: () => toolResults,           // re-read each attempt, so new tool calls count
  maxAttempts: 3,
  generate: async ({ feedback, previous }) => {
    // Call your model. On a retry, send `previous` back as the assistant turn
    // and `feedback` as the next user turn.
    return callModel(feedback);
  },
});
```

A full tool-use loop with the Claude API is in [`examples/claude-agent.ts`](examples/claude-agent.ts).

### Throw instead

```ts
import { assertGrounded, UnsupportedNumbersError } from 'llm-number-guard';

try {
  assertGrounded(answer, toolResults);
} catch (err) {
  if (err instanceof UnsupportedNumbersError) log.warn(err.result.unsupported);
}
```

## Options

| Option | Default | What it does |
|---|---|---|
| `relativeTolerance` | `0` | Also accept numbers within this relative distance of a source (`0.01` = 1%). |
| `ignoreListMarkers` | `true` | Skip `1.` / `2)` at the start of a line. |
| `ignoreYears` | `false` | Skip four-digit years from 1900 to 2100. |
| `allow` | `[]` | Constants that are always fine, such as `[7, 12, 100]`. |
| `ignore` | none | `(n, answer) => boolean` for your own rules, such as skipping ticket IDs after `#`. |

Each verdict carries a `reason` (`"matches 842"`, `"list marker"`, `"not found in sources"`), so you can log exactly why an answer was rejected.

## Design notes

- **Strict by default.** A grounding check that waves numbers through defeats its purpose. Loosen it on purpose with `relativeTolerance` or `allow`.
- **Rounding, not tolerance, does most of the work.** Matching at the precision shown accepts `1.2M` for `1,234,567` but rejects `1.20M`, which claims a precision the data doesn't support. A fixed percentage tolerance can't tell those apart.
- **Derived numbers are rejected on purpose.** If the model multiplies `120 × 19.99` itself, the check fails. The fix is a tool that returns the total, so the arithmetic happens in tested code.
- **Identifiers aren't numbers.** `v2`, `H100`, `B2B`, `3.5x` and `A-17` are skipped by the extractor.

## Development

```bash
npm install
npm test        # builds with tsc, then runs 38 tests with node:test
```

CI runs the suite on Node 18, 20 and 22 for every push and pull request.

## License

MIT © [Faheem Ahmed](https://faheemahmed210.github.io)

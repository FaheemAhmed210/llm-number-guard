/**
 * Example: a reporting agent on the Claude API whose answers are checked
 * by llm-number-guard before they reach the user.
 *
 *   npm install @anthropic-ai/sdk github:FaheemAhmed210/llm-number-guard
 *   ANTHROPIC_API_KEY=... npx tsx examples/claude-agent.ts
 *
 * The tools here return sample data. In a real service they would query your database.
 */
import Anthropic from '@anthropic-ai/sdk';
import { generateGrounded } from 'llm-number-guard';

const client = new Anthropic();
const MODEL = 'claude-sonnet-5-5';

// Sample data standing in for database queries.
const tools: Record<string, (input: any) => unknown> = {
  get_revenue: ({ quarter }) => ({ quarter, revenue: 1_234_567, orders: 842 }),
  get_refund_rate: ({ quarter }) => ({ quarter, refundRate: 0.125 }),
};

const toolDefs: Anthropic.Tool[] = [
  {
    name: 'get_revenue',
    description: 'Total revenue and order count for a quarter.',
    input_schema: { type: 'object', properties: { quarter: { type: 'string' } }, required: ['quarter'] },
  },
  {
    name: 'get_refund_rate',
    description: 'Refund rate for a quarter, as a fraction (0.1 = 10%).',
    input_schema: { type: 'object', properties: { quarter: { type: 'string' } }, required: ['quarter'] },
  },
];

const SYSTEM =
  'You answer questions about sales. Never calculate figures yourself: every number in your answer ' +
  'must come from a tool result, exactly or rounded. If a figure is missing, say so.';

async function ask(question: string) {
  const toolResults: unknown[] = []; // every tool output this conversation produced
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: question }];

  const { answer, attempts } = await generateGrounded({
    sources: () => toolResults,
    maxAttempts: 3,
    generate: async ({ feedback, previous }) => {
      if (feedback && previous) {
        messages.push({ role: 'assistant', content: previous }, { role: 'user', content: feedback });
      }
      // Standard tool-use loop: keep calling tools until the model writes a final answer.
      for (;;) {
        const res = await client.messages.create({ model: MODEL, max_tokens: 1024, system: SYSTEM, tools: toolDefs, messages });
        messages.push({ role: 'assistant', content: res.content });
        const calls = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
        if (calls.length === 0) {
          return res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
        }
        messages.push({
          role: 'user',
          content: calls.map((call) => {
            const output = tools[call.name](call.input);
            toolResults.push(output);
            return { type: 'tool_result' as const, tool_use_id: call.id, content: JSON.stringify(output) };
          }),
        });
      }
    },
  });

  console.log(`${answer}\n(grounded after ${attempts} attempt${attempts > 1 ? 's' : ''})`);
}

ask('How did Q3 go? Include revenue, orders and the refund rate.').catch((err) => {
  console.error(err.message);
  process.exit(1);
});

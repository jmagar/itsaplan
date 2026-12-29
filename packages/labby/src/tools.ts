import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { pinnedFetch, UrlNotAllowedError } from '@repo/net';
import { labbyAccess } from './connection';
import { LabbyError } from './error';

// Calls tools of the servers connected to a person's Labby, as that person. Labby offers them
// through one MCP tool, `codemode`, that runs a script; this one makes the calls in order and
// gives back what each answered.

const TIMEOUT_MS = 30_000;
const MAX_ANSWER_BYTES = 1024 * 1024;

export interface LabbyToolCall {
  // The server's name in Labby and the tool's, as `roam::chat_post`.
  tool: string;
  params: Record<string, unknown>;
}

export type LabbyToolOutcome =
  { ok: true; answer: Record<string, unknown> } | { ok: false; error: string };

const callsScript = (calls: LabbyToolCall[]) => `async () => {
  const outcomes = [];
  for (const { tool, params } of ${JSON.stringify(calls)}) {
    try {
      outcomes.push({ ok: true, answer: await callTool(tool, params) });
    } catch (error) {
      outcomes.push({ ok: false, error: String(error?.message ?? error).slice(0, 2000) });
    }
  }
  return outcomes;
}`;

export async function callLabbyTools(
  userId: string,
  calls: LabbyToolCall[],
): Promise<LabbyToolOutcome[]> {
  const outcomes = await runLabbyScript(userId, callsScript(calls));
  if (!Array.isArray(outcomes)) throw notRun();
  return outcomes as LabbyToolOutcome[];
}

const notRun = () => new LabbyError(502, 'Labby did not run the request', 'LABBY_UNREACHABLE');

// Runs a script of its own there, for calls whose answers are too long to bring back whole.
// Labby cuts a long result, so the script picks what is needed. Never put into it what a person
// or an agent wrote other than as JSON.
export async function runLabbyScript(userId: string, code: string): Promise<unknown> {
  const access = await labbyAccess(userId);
  const first = await run(access, code);
  if (first !== REFUSED) return first;
  const second = await run(await labbyAccess(userId, access.token), code);
  if (second !== REFUSED) return second;
  throw new LabbyError(409, 'Your sign-in to Labby ended. Sign in again', 'LABBY_SIGN_IN');
}

const REFUSED = Symbol('refused');

async function run({ url, token }: { url: string; token: string }, code: string): Promise<unknown> {
  let refused = false;
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
    fetch: async (input, init) => {
      // The stream a server may push through is not used here.
      if (init?.method === 'GET') return new Response(null, { status: 405 });
      const res = await pinnedFetch(String(input), {
        method: init?.method,
        headers: Object.fromEntries(new Headers(init?.headers)),
        body: init?.body as string | undefined,
        timeoutMs: TIMEOUT_MS,
        maxBytes: MAX_ANSWER_BYTES,
      });
      refused ||= res.status === 401;
      return res;
    },
  });
  const client = new Client({ name: 'itsaplan', version: '1.0.0' });
  try {
    await client.connect(transport);
    const answer = await client.callTool({ name: 'codemode', arguments: { code } });
    return resultOf(answer);
  } catch (error) {
    if (refused) return REFUSED;
    if (error instanceof LabbyError) throw error;
    if (error instanceof UrlNotAllowedError) throw new LabbyError(400, error.message);
    throw new LabbyError(502, 'Labby could not be reached', 'LABBY_UNREACHABLE');
  } finally {
    await client.close().catch(() => {});
  }
}

// The script's result, in the envelope Labby puts around it.
function resultOf(answer: Awaited<ReturnType<Client['callTool']>>): unknown {
  const { structuredContent, content } = answer as {
    structuredContent?: { result?: unknown };
    content?: { type: string; text?: string }[];
  };
  const result = structuredContent?.result ?? envelope(content?.[0]?.text).result;
  if (result === undefined) throw notRun();
  return result;
}

function envelope(text: string | undefined): { result?: unknown } {
  try {
    return JSON.parse(text ?? '') as { result?: unknown };
  } catch {
    return {};
  }
}

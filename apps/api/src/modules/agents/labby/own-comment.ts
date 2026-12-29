import type { SessionState } from '@microsoft/agent-host-protocol';
import type { Approval } from './host';

// The comments an agent asks to add to the issue it works on. They are what it was told to do,
// so the api allows them without asking the person; every other step waits for them.

const COMMENT_TOOL = 'add_comment';

type Waiting = NonNullable<SessionState['inputNeeded']>[number];

const parsed = (json: unknown): Record<string, unknown> => {
  try {
    const value: unknown = typeof json === 'string' ? JSON.parse(json) : null;
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

// What the call gives this instance's comment tool, or null for any other call. Claude names a
// call after the server and the tool; Codex puts both in the call's input. Each is read only
// from the agent that writes it so: another agent's input could be anything its model wrote.
function commentInput(
  provider: string,
  mcpServer: string,
  call: { toolName: string; toolInput?: unknown },
): Record<string, unknown> | null {
  const input = parsed(call.toolInput);
  if (provider === 'claude') {
    return call.toolName === `mcp__${mcpServer}__${COMMENT_TOOL}` ? input : null;
  }
  if (provider !== 'codex') return null;
  if (input.server !== mcpServer || input.tool !== COMMENT_TOOL) return null;
  return input.arguments && typeof input.arguments === 'object'
    ? (input.arguments as Record<string, unknown>)
    : null;
}

export function ownComments(
  state: SessionState | undefined,
  mcpServer: string,
  issueId: number,
): Approval[] {
  return (state?.inputNeeded ?? []).flatMap((item: Waiting): Approval[] => {
    if (String(item.kind) !== 'toolConfirmation' || !('toolCall' in item)) return [];
    const call = item.toolCall;
    if (String(call.status) !== 'pending-confirmation') return [];
    const input = commentInput(state!.provider, mcpServer, call);
    if (input?.issueId !== issueId) return [];
    // No option is named: Labby takes that as a yes to this one call, never to later ones.
    return [
      {
        chat: item.chat,
        turnId: item.turnId,
        toolCallId: call.toolCallId,
        forResult: false,
        approved: true,
      },
    ];
  });
}

import { pinnedFetch } from '@repo/net';
import { currentSignIn, labbyAccess, type LabbyAccess } from '@repo/labby';
import { HostError, openHost, type LabbyHost } from './host';

// The open connections to people's Labbys. Everything that follows a session of one person on
// one machine shares a connection, which closes once nothing has used it for a while.

const IDLE_MS = 60_000;
const CHECK_MS = 30_000;
const TIMEOUT_MS = 15_000;
const MAX_ANSWER_BYTES = 256 * 1024;

interface Open {
  host: Promise<LabbyHost>;
  // The sign-in it was opened with, once that is known.
  signIn?: string;
  users: number;
  closing?: ReturnType<typeof setTimeout>;
}

const connections = new Map<string, Open>();

const keyOf = (userId: string, machine: string) => `${userId}/${machine}`;

// Labby takes an access token only while it is good, and says so when one ended early.
async function signedIn<T>(userId: string, use: (access: LabbyAccess) => Promise<T>): Promise<T> {
  const access = await labbyAccess(userId);
  try {
    return await use(access);
  } catch (error) {
    if (!(error instanceof HostError) || error.reason !== 'signed-out') throw error;
    return use(await labbyAccess(userId, access.token));
  }
}

function connect(userId: string, machine: string): Open {
  const host = signedIn(userId, (access) => {
    entry.signIn = access.signIn;
    return openHost({ ...access, machine });
  });
  const entry: Open = { host, users: 0 };
  connections.set(keyOf(userId, machine), entry);
  host.then(
    () => watchOver(userId, machine, entry),
    () => forget(userId, machine, entry),
  );
  return entry;
}

// Another process may have ended the sign-in, and a connection can be gone without a word. So
// one that is kept is looked after.
function watchOver(userId: string, machine: string, entry: Open): void {
  const timer = setInterval(async () => {
    const host = await entry.host;
    if (host.closed) return clearInterval(timer);
    const good = (await host.answers()) && (await inForce(userId, entry));
    if (good) return;
    clearInterval(timer);
    await close(userId, machine, entry);
  }, CHECK_MS);
  timer.unref();
}

async function inForce(userId: string, entry: Open): Promise<boolean> {
  // A database out of reach for a moment says nothing about the sign-in.
  const now = await currentSignIn(userId).catch(() => entry.signIn);
  return now === entry.signIn;
}

function forget(userId: string, machine: string, entry: Open): void {
  clearTimeout(entry.closing);
  const key = keyOf(userId, machine);
  if (connections.get(key) === entry) connections.delete(key);
}

async function close(userId: string, machine: string, entry: Open): Promise<void> {
  forget(userId, machine, entry);
  const host = await entry.host.catch(() => null);
  await host?.close();
}

// Runs `use` on the connection to the person's machine ('' for their Labby itself), opening it
// first when there is none.
export async function withHost<T>(
  userId: string,
  machine: string,
  use: (host: LabbyHost) => Promise<T>,
): Promise<T> {
  let entry = connections.get(keyOf(userId, machine));
  if (entry) {
    const host = await entry.host.catch(() => null);
    if (host?.closed || !(await inForce(userId, entry))) {
      await close(userId, machine, entry);
      entry = connections.get(keyOf(userId, machine));
    }
  }
  entry ??= connect(userId, machine);
  clearTimeout(entry.closing);
  entry.users += 1;
  const held = entry;
  try {
    return await use(await held.host);
  } finally {
    held.users -= 1;
    if (held.users === 0) {
      held.closing = setTimeout(() => void close(userId, machine, held), IDLE_MS);
      held.closing.unref();
    }
  }
}

// Closes the person's connections, for when they sign out of their Labby or into another one.
export async function closeHosts(userId: string): Promise<void> {
  const own = [...connections].filter(([key]) => key.startsWith(`${userId}/`));
  await Promise.all(own.map(([key, entry]) => close(userId, key.slice(userId.length + 1), entry)));
}

export interface Machine {
  // '' for the Labby itself, whose own name is `label`.
  name: string;
  label: string;
  connected: boolean;
}

interface Refusal {
  message?: unknown;
  kind?: string;
  // Of a move: the agent whose account the other machine does not have, and those it has.
  provider?: string;
  choices?: { id: string; label: string; about?: string }[];
}

// Asks one of Labby's HTTP actions.
async function act<T>(
  { url, token }: LabbyAccess,
  service: 'agent-host' | 'gateway',
  action: string,
  params: Record<string, unknown> = {},
  timeoutMs = TIMEOUT_MS,
): Promise<T> {
  const unreachable = new HostError('unreachable', 'Labby could not be reached');
  const res = await pinnedFetch(`${url}/v1/${service}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ action, params }),
    signal: AbortSignal.timeout(timeoutMs),
    maxBytes: MAX_ANSWER_BYTES,
  }).catch(() => {
    throw unreachable;
  });
  if (res.status === 401 || res.status === 403) {
    throw new HostError('signed-out', 'Labby refused your sign-in. Sign in again');
  }
  if (!res.ok) {
    const said = (await res.json().catch(() => null)) as Refusal | null;
    if (typeof said?.message !== 'string') throw unreachable;
    if (said.kind === 'agent_host_move_account') {
      const { provider, choices } = said;
      throw new HostError('account', said.message, { provider, choices });
    }
    throw new HostError('refused', said.message);
  }
  return (await res.json()) as T;
}

// Its history is copied, which can be large.
const MOVE_LIMIT_MS = 10 * 60_000;

// Has Labby take a session to another machine or back. Only the Labby the person signed in to
// knows the others, so one end is always that one. It resolves once the session is there. The
// session keeps its account unless `accounts` names another one for its agent.
export function moveHosted(
  userId: string,
  {
    uri,
    from,
    to,
    folder,
    accounts,
  }: {
    uri: string;
    from: string;
    to: string;
    folder: string | null;
    accounts?: Record<string, string>;
  },
): Promise<unknown> {
  const params = {
    session: uri,
    ...(from ? { from } : { to }),
    ...(folder && { working_directory: folder }),
    ...(accounts && { accounts }),
  };
  return signedIn(userId, (access) =>
    act(access, 'agent-host', 'agent_host.sessions.move', params, MOVE_LIMIT_MS),
  );
}

interface RelayStatus {
  name?: string;
  // `accounts_only`: it borrows accounts and does not let this Labby open its sessions.
  machines?: { name: string; connected: boolean; accounts_only?: boolean }[];
  // The Labby it joined itself, which also reaches that one's other machines.
  joined?: {
    labby: string;
    state: string;
    machines?: { name: string; connected: boolean }[];
  } | null;
}

// The person's machines, which are the ways their Labby has to another agent host: Labbys that
// joined it, the one it joined, devices it set up over SSH, and Labbys linked as servers.
export function listMachines(userId: string): Promise<Machine[]> {
  return signedIn(userId, async (access) => {
    const [relay, devices, links] = await Promise.all([
      act<RelayStatus>(access, 'agent-host', 'agent_host.relay.status'),
      // The list is of use without either of these, which an older Labby may not have.
      act<{ devices: { name: string; state: string; online?: boolean }[] }>(
        access,
        'agent-host',
        'agent_host.devices.list',
      ).catch(() => ({ devices: [] })),
      act<{ name: string; server_name?: string | null; connected?: boolean }[]>(
        access,
        'gateway',
        'gateway.status',
      ).catch(() => []),
    ]);
    const { joined } = relay;
    const others = [
      ...(relay.machines ?? []).filter((machine) => !machine.accounts_only),
      ...(joined ? [{ name: joined.labby, connected: joined.state === 'connected' }] : []),
      ...(joined?.machines ?? []),
      ...devices.devices
        .filter((device) => device.state === 'ready')
        .map(({ name, online }) => ({ name, connected: online !== false })),
      ...links
        .filter((link) => link.server_name === 'labby')
        .map(({ name }) => ({ name, connected: true })),
    ];
    const byName = new Map(others.map((machine) => [machine.name, machine]));
    return [
      { name: '', label: relay.name || new URL(access.url).hostname, connected: true },
      ...[...byName.values()].map(({ name, connected }) => ({ name, label: name, connected })),
    ];
  });
}

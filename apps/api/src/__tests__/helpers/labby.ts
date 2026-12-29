// A stand-in for a person's Labby on localhost: the OAuth sign-in, and the `codemode` tool of its
// MCP server, which runs the script it is given against `answer`.
export class StubLabby {
  readonly calls: { tool: string; params: Record<string, unknown> }[] = [];
  // What the sign-in grants, and whether its refresh token still works.
  scope = 'lab:read lab:admin';
  refuseRefresh = false;
  refuseRegistration = false;
  tokenSeconds = 3600;
  // Holds the answer to a sign-in or a renewal back.
  tokenGate: Promise<void> | null = null;
  readonly tokenRequests: Record<string, string>[] = [];
  readonly revoked: string[] = [];
  // What a tool answers. One that throws is a tool that failed.
  answer: (tool: string, params: Record<string, unknown>) => unknown = () => ({});

  protected readonly live = new Set<string>();
  private readonly codes = new Map<string, string>();
  private issued = 0;
  protected readonly server = this.serve();

  protected serve(): Bun.Server<unknown> {
    return Bun.serve({ port: 0, fetch: (req) => this.http(req) });
  }

  get url(): string {
    return `http://127.0.0.1:${this.server.port}`;
  }

  stop(): Promise<void> {
    return this.server.stop(true);
  }

  // Ends the access tokens given out so far, as their expiry does.
  expireTokens(): void {
    this.live.clear();
  }

  // The person signs in at the address they were sent to; the answer is what their browser
  // brings back.
  approve(authorizeUrl: string): { code: string; state: string; iss: string } {
    const query = new URL(authorizeUrl).searchParams;
    const code = `code-${++this.issued}`;
    this.codes.set(code, query.get('code_challenge')!);
    return { code, state: query.get('state')!, iss: this.url };
  }

  protected async http(req: Request): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname === '/.well-known/oauth-authorization-server') {
      return Response.json({
        issuer: this.url,
        authorization_endpoint: `${this.url}/authorize`,
        token_endpoint: `${this.url}/token`,
        registration_endpoint: `${this.url}/register`,
        revocation_endpoint: `${this.url}/revoke`,
      });
    }
    if (pathname === '/register') {
      return this.refuseRegistration
        ? Response.json({ error: 'invalid_redirect_uri' }, { status: 400 })
        : Response.json({ client_id: 'client-1' });
    }
    if (pathname === '/token') {
      const answer = this.token(await req.text());
      await this.tokenGate;
      return answer;
    }
    if (pathname === '/revoke') {
      this.revoked.push(new URLSearchParams(await req.text()).get('token')!);
      return new Response(null, { status: 200 });
    }
    const token = req.headers.get('authorization')?.replace('Bearer ', '') ?? '';
    if (!this.live.has(token)) return new Response('sign in', { status: 401 });
    return this.mcp(await req.json());
  }

  private async mcp(message: {
    id?: number;
    method: string;
    params: { protocolVersion?: string; arguments: { code: string } };
  }): Promise<Response> {
    const answer = (result: unknown) => Response.json({ jsonrpc: '2.0', id: message.id, result });
    if (message.method === 'initialize') {
      return answer({
        protocolVersion: message.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'labby', version: '1.0.0' },
      });
    }
    if (message.method !== 'tools/call') return new Response(null, { status: 202 });
    const callTool = async (tool: string, params: Record<string, unknown>) => {
      this.calls.push({ tool, params });
      return this.answer(tool, params);
    };
    const script = new Function('callTool', `return (${message.params.arguments.code})()`);
    const result = (await script(callTool)) as unknown;
    return answer({ content: [{ type: 'text', text: JSON.stringify({ result }) }] });
  }

  private token(body: string): Response {
    const form = Object.fromEntries(new URLSearchParams(body));
    this.tokenRequests.push(form);
    if (form.grant_type === 'refresh_token') {
      if (this.refuseRefresh) return Response.json({ error: 'invalid_grant' }, { status: 400 });
    } else {
      const challenge = this.codes.get(form.code);
      this.codes.delete(form.code);
      const verifier = new Bun.CryptoHasher('sha256').update(form.code_verifier ?? '');
      if (!challenge || verifier.digest('base64url') !== challenge) {
        return Response.json({ error: 'invalid_grant' }, { status: 400 });
      }
    }
    const token = `access-${++this.issued}`;
    this.live.add(token);
    return Response.json({
      access_token: token,
      token_type: 'Bearer',
      expires_in: this.tokenSeconds,
      refresh_token: `refresh-${this.issued}`,
      scope: this.scope,
    });
  }
}

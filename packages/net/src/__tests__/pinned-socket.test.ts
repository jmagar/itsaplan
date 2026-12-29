import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { PrivateAddressError, pinnedSocketTarget, pinnedWebSocket } from '../index';

describe('pinnedWebSocket', () => {
  const environment = process.env.NODE_ENV;
  let server: ReturnType<typeof Bun.serve>;

  beforeEach(() => {
    process.env.NODE_ENV = 'development';
    server = Bun.serve({
      port: 0,
      fetch(req, srv) {
        if (req.headers.get('authorization') !== 'Bearer right') {
          return new Response('no', { status: 401 });
        }
        return srv.upgrade(req, { data: undefined })
          ? undefined
          : new Response('no', { status: 400 });
      },
      websocket: {
        open: (socket) => void socket.send('hello'),
        message() {},
      },
    });
  });

  afterEach(async () => {
    process.env.NODE_ENV = environment;
    await server.stop(true);
  });

  const url = () => `http://127.0.0.1:${server.port}/v1/agent-host`;

  it('opens a socket with the headers', async () => {
    const socket = await pinnedWebSocket(url(), { headers: { authorization: 'Bearer right' } });
    const first = await new Promise((resolve) => {
      socket.addEventListener('message', (event) => resolve(event.data), { once: true });
    });
    expect(first).toBe('hello');
    socket.close();
  });

  it('rejects when the server refuses the upgrade or does not answer in time', async () => {
    await expect(
      pinnedWebSocket(url(), { headers: { authorization: 'Bearer wrong' } }),
    ).rejects.toThrow('401');

    const silent = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
    await expect(
      pinnedWebSocket(`http://127.0.0.1:${silent.port}/`, { timeoutMs: 50 }),
    ).rejects.toThrow('request timed out');
    silent.stop(true);
  });

  it('refuses a private address outside development', async () => {
    process.env.NODE_ENV = 'test';
    await expect(pinnedWebSocket(`https://127.0.0.1:${server.port}/`, {})).rejects.toBeInstanceOf(
      PrivateAddressError,
    );
  });

  it('connects to the checked address and verifies the certificate against the name', () => {
    const target = pinnedSocketTarget(new URL('https://lab.example:8443/v1?x=1'), {
      address: '203.0.113.9',
      family: 4,
    });
    expect(target).toEqual({
      url: 'wss://203.0.113.9:8443/v1?x=1',
      headers: { host: 'lab.example:8443' },
      tls: { serverName: 'lab.example' },
    });
    expect(
      pinnedSocketTarget(new URL('https://lab.example/v1'), { address: '2001:db8::1', family: 6 })
        .url,
    ).toBe('wss://[2001:db8::1]/v1');
  });
});

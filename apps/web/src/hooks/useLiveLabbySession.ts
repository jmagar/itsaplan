import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api/core/client';
import { followLabbySession } from '@/lib/api/endpoints/labby';
import { applyLabbyFrame, NO_LABBY_SESSION, type LiveLabbySession } from '@/utils/labbySession';

const RETRY_BASE_MS = 1_000;
const RETRY_CAP_MS = 15_000;

// Follows an agent session of the caller while the screen shows it. The api keeps up its
// connection to Labby; this keeps up the one to the api.
export function useLiveLabbySession(sessionId: number | null): LiveLabbySession {
  const [shown, setShown] = useState({ sessionId, live: NO_LABBY_SESSION });

  useEffect(() => {
    if (sessionId === null) return;
    const leave = new AbortController();
    void follow(sessionId, leave.signal, (change) =>
      setShown((now) => ({
        sessionId,
        live: change(now.sessionId === sessionId ? now.live : NO_LABBY_SESSION),
      })),
    );
    return () => leave.abort();
  }, [sessionId]);

  return shown.sessionId === sessionId ? shown.live : NO_LABBY_SESSION;
}

async function follow(
  sessionId: number,
  signal: AbortSignal,
  show: (change: (live: LiveLabbySession) => LiveLabbySession) => void,
): Promise<void> {
  for (let failures = 0; !signal.aborted; failures++) {
    try {
      let final = false;
      for await (const frame of followLabbySession(sessionId, signal)) {
        failures = 0;
        final = frame.type === 'offline' && frame.final;
        show((live) => applyLabbyFrame(live, frame));
      }
      if (final) return;
    } catch (error) {
      if (signal.aborted) return;
      const refused = error instanceof ApiError && error.status >= 400 && error.status < 500;
      const offline = {
        error: error instanceof Error ? error.message : String(error),
        code: error instanceof ApiError ? (error.code ?? null) : null,
        final: refused,
      };
      show((live) => ({ ...live, offline }));
      if (refused) return;
    }
    await pause(Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** failures), signal);
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

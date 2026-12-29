import { apiFailure } from './client';

// The frames of one SSE connection: separated by a blank line, each carrying a single
// JSON-encoded event on its `data:` line and, on a resumable stream, the `id:` a
// reconnect resumes from. Throws ApiError when the request failed before the stream.
export async function* readSseFrames(
  res: Response,
): AsyncGenerator<{ id: number | null; data: string }> {
  if (!res.ok || !res.body) throw await apiFailure(res);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    let sep: number;
    while ((sep = buffer.indexOf('\n\n')) !== -1) {
      const lines = buffer.slice(0, sep).split('\n');
      buffer = buffer.slice(sep + 2);
      const dataLine = lines.find((l) => l.startsWith('data:'));
      if (!dataLine) continue;
      const idLine = lines.find((l) => l.startsWith('id:'));
      yield {
        id: idLine ? Number(idLine.slice(3).trim()) : null,
        data: dataLine.slice(5).trim(),
      };
    }
  }
}

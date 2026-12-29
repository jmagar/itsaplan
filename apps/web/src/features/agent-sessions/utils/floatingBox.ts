export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const LEAST = { w: 360, h: 320 };
const START = { w: 440, h: 620 };
const START_GAP = 24;
export const MARGIN = 8;

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high));

export function startBox(room: { w: number; h: number }): Box {
  const h = Math.min(START.h, room.h - 2 * MARGIN);
  return { ...START, h, x: room.w - START.w - START_GAP, y: room.h - h - START_GAP };
}

// The box inside the page, however the page changed since.
export function fitBox(box: Box, room: { w: number; h: number }): Box {
  const w = clamp(box.w, LEAST.w, room.w - 2 * MARGIN);
  const h = clamp(box.h, Math.min(LEAST.h, room.h - 2 * MARGIN), room.h - 2 * MARGIN);
  return {
    w,
    h,
    x: clamp(box.x, MARGIN, room.w - w - MARGIN),
    y: clamp(box.y, MARGIN, room.h - h - MARGIN),
  };
}

// The box after a drag of `edge` ('n', 'se'…), or of all of it for ''. The other edges stay.
export function draggedBox(
  from: Box,
  dx: number,
  dy: number,
  edge: string,
  room: { w: number; h: number },
): Box {
  if (!edge) return fitBox({ ...from, x: from.x + dx, y: from.y + dy }, room);
  const box = { ...from };
  if (edge.includes('e')) box.w = clamp(from.w + dx, LEAST.w, room.w - MARGIN - from.x);
  if (edge.includes('s')) box.h = clamp(from.h + dy, LEAST.h, room.h - MARGIN - from.y);
  if (edge.includes('w')) {
    box.w = clamp(from.w - dx, LEAST.w, from.x + from.w - MARGIN);
    box.x = from.x + from.w - box.w;
  }
  if (edge.includes('n')) {
    box.h = clamp(from.h - dy, LEAST.h, from.y + from.h - MARGIN);
    box.y = from.y + from.h - box.h;
  }
  return fitBox(box, room);
}

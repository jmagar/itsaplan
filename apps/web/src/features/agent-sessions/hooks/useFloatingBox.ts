import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { draggedBox, fitBox, startBox, type Box } from '../utils/floatingBox';

const KEY = 'agentSession:window';
const STEP = 16;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

const room = () => ({ w: window.innerWidth, h: window.innerHeight });

function stored(): Box | null {
  try {
    const box = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Box | null;
    return box && [box.x, box.y, box.w, box.h].every(Number.isFinite) ? box : null;
  } catch {
    return null;
  }
}

function store(box: Box): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(box));
  } catch {
    // Storage unavailable (private mode / quota); the window still moves.
  }
}

// The place and size of a window the person drags by what is marked `data-drag`, and by an edge
// marked `data-edge`. The arrow keys move it while it has the focus itself, and with Shift they
// resize it. Kept per browser.
export function useFloatingBox(floating: boolean) {
  const [box, setBox] = useState<Box | null>(null);
  const [held, setHeld] = useState(false);
  const letGo = useRef<(() => void) | null>(null);
  // Known from the first render on: a window that is not drawn once loses its focus and scroll.
  if (floating && !box) setBox(fitBox(stored() ?? startBox(room()), room()));

  useLayoutEffect(() => {
    if (!floating) return;
    const fit = () => setBox((now) => now && fitBox(now, room()));
    fit();
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
      letGo.current?.();
    };
  }, [floating]);

  function onPointerDown(e: PointerEvent<HTMLElement>) {
    if (!floating || !box || e.button !== 0 || !(e.target instanceof Element)) return;
    const edge = e.target.closest<HTMLElement>('[data-edge]')?.dataset.edge;
    const bar = e.target.closest('[data-drag]') && !e.target.closest('button, a');
    if (edge === undefined && !bar) return;
    // Text would be selected along the way.
    e.preventDefault();
    let last = box;
    const slide = (move: globalThis.PointerEvent) => {
      last = draggedBox(
        box,
        move.clientX - e.clientX,
        move.clientY - e.clientY,
        edge ?? '',
        room(),
      );
      setBox(last);
    };
    const drop = () => {
      window.removeEventListener('pointermove', slide);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', drop);
      letGo.current = null;
      setHeld(false);
      store(last);
    };
    window.addEventListener('pointermove', slide);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop);
    letGo.current = drop;
    setHeld(true);
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    const by = ARROWS[e.key];
    if (!floating || !box || !by || e.target !== e.currentTarget) return;
    e.preventDefault();
    const next = draggedBox(box, ...by, e.shiftKey ? 'se' : '', room());
    setBox(next);
    store(next);
  }

  return { box, held, onPointerDown, onKeyDown };
}

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { draggedBox, fitBox, startBox } from './floatingBox';

const room = { w: 1200, h: 800 };

describe('floating box', () => {
  it('starts at the bottom end of the page, and on a low one leaves its margin', () => {
    assert.deepEqual(startBox(room), { w: 440, h: 620, x: 736, y: 156 });
    assert.equal(fitBox(startBox({ w: 1200, h: 500 }), { w: 1200, h: 500 }).y, 8);
  });

  it('moves, and stays on the page', () => {
    const box = { x: 100, y: 100, w: 400, h: 400 };
    assert.deepEqual(draggedBox(box, 20, -30, '', room), { ...box, x: 120, y: 70 });
    assert.deepEqual(draggedBox(box, -900, 900, '', room), { ...box, x: 8, y: 392 });
  });

  it('keeps the opposite edge where it is when one is dragged', () => {
    const box = { x: 100, y: 100, w: 400, h: 400 };
    assert.deepEqual(draggedBox(box, -50, 0, 'w', room), { ...box, x: 50, w: 450 });
    assert.deepEqual(draggedBox(box, 300, 300, 'nw', room), { x: 140, y: 180, w: 360, h: 320 });
    assert.deepEqual(draggedBox(box, 2000, 10, 'se', room), { ...box, w: 1092, h: 410 });
  });

  it('comes back in when the page got smaller', () => {
    const box = { x: 900, y: 500, w: 440, h: 620 };
    assert.deepEqual(fitBox(box, { w: 800, h: 600 }), { x: 352, y: 8, w: 440, h: 584 });
  });
});

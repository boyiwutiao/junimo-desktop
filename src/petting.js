'use strict';

// The renderer supplies unpressed moves over opaque pixels in the 20 × 37 grid.
class HeadStrokes {
  #path = [];
  #readyAt = -Infinity;

  reset() {
    this.#path.length = 0;
  }

  move(x, y, time) {
    if (time < this.#readyAt) return false;
    if (!(x >= 4 && x <= 16 && y >= 21 && y < 29 && Number.isFinite(time))) {
      this.reset();
      return false;
    }
    const path = this.#path;
    const last = path.at(-1);
    if (last && (time < last.time || time - last.time > 450)) this.reset();

    // Look back for a turning point at least three cells from both ends.
    // Extrema, unlike accumulated distance, ignore small reversals and jitter.
    const reach = 3 - 1e-6; // Fractional grid positions can round 9 DIP / 3 down.
    let left = x, right = x, top = y, bottom = y;
    for (let i = path.length - 1; i >= 0; i--) {
      const p = path[i];
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
      if (time - p.time > 1100 || bottom - top > 3) {
        path.splice(0, i + 1);
        break;
      }
      if (Math.min(x, p.x) - left >= reach || right - Math.max(x, p.x) >= reach) {
        this.reset();
        this.#readyAt = time + 1600;
        return true;
      }
      left = Math.min(left, p.x);
      right = Math.max(right, p.x);
    }
    path.push({x, y, time});
    return false;
  }
}

if (typeof window !== 'undefined') window.HeadStrokes = HeadStrokes;
if (typeof module !== 'undefined' && module.exports) module.exports = HeadStrokes;

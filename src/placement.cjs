'use strict';

const defaultUnit = 14 / 3;
const sizes = new Map([[3, '迷你'], [defaultUnit, '小巧（默认）'], [7, '中号'], [10, '大号'], [14, '原始像素']]);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function size(unit) { return { width: Math.round(20 * unit), height: Math.round(37 * unit) }; }
// The standing sprite runs from the sprout to the feet, 15 of the 37 rows.
function bodyHeight({width,height},scale=1) {
  return Math.round(15*Math.min(Math.round(width*scale)/20,Math.round(height*scale)/37));
}
function place(area, unit, position) {
  const { width, height } = size(unit);
  const right = area.x + area.width - width;
  const bottom = area.y + area.height - height;
  return {
    width, height,
    x: clamp(position?.x ?? right - 32, area.x, right),
    y: clamp(position?.y ?? bottom - 24, area.y, bottom)
  };
}
function anchor(bounds, unit) {
  const s = size(unit);
  return {
    x: Math.round(bounds.x + (bounds.width - s.width) / 2),
    y: bounds.y + bounds.height - s.height
  };
}
module.exports = { defaultUnit, sizes, size, bodyHeight, place, anchor };

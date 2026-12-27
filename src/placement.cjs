'use strict';

const defaultUnit = 14 / 3;
const frameCols = 28; // room for 26 columns of hay and a transparent pixel on each side
const sizes = new Map([[3, '小号'], [defaultUnit, '标准（默认）'], [7, '放大']]);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function size(unit) { return { width: Math.round(frameCols * unit), height: Math.round(37 * unit) }; }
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
// Pre-1.8.1 settings used a 20-column window. Keep the feet in place on upgrade.
function restorePlacement({unit: saved, frameCols: cols, x, y}) {
  const retired = saved === 10 || saved === 14;
  const unit = retired ? 7 : sizes.has(saved) ? saved : defaultUnit;
  if (![x,y].every(n => Number.isSafeInteger(n) && Math.abs(n) < 100000)) return { unit };
  const oldUnit = retired ? saved : unit;
  const width = Math.round((cols === frameCols ? frameCols : 20) * oldUnit);
  const height = Math.round(37 * oldUnit);
  return { unit, position: anchor({x, y, width, height}, unit) };
}
module.exports = { defaultUnit, sizes, size, bodyHeight, place, anchor, frameCols, restorePlacement };

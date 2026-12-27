'use strict';

// The flock waits for its straggler between the two walking sequences.
function flockProgress(ms) {
  return (Math.min(1920,Math.max(0,ms-480))+Math.min(960,Math.max(0,ms-3360)))/2880;
}
const { run:runDuration, chicks:flockDuration } = require('./gestures.js').durations;

// Coordinates are Electron screen DIP, including negative origins on secondary monitors.
function planWalk(start, area, random = Math.random, running = false) {
  const right = area.x + area.width - start.width;
  const bottom = area.y + area.height - start.height;
  if (start.x < area.x || start.y < area.y || start.x > right || start.y > bottom) return null;

  // Prefer sideways steps. When near an edge, turn inward instead of walking in place.
  // A wider transparent margin should not change the pet's stride.
  const strideWidth = Math.min(start.width, Math.floor(start.height * 20 / 37));
  const speed = Math.max(42, Math.min(92, strideWidth * 0.6));
  // A short mostly horizontal dash follows the side-facing run animation.
  const distance = running ? Math.min(180, 24 + strideWidth * 1.1)
    : speed * (1.9 + 2.1 * random());
  const slope = (random() - 0.5) * (running ? 0.5 : 1.5);
  const horizontal = distance / Math.hypot(1,slope);
  function offset(at, low, high, delta) {
    const dest = at + delta;
    if (dest >= low && dest <= high) return Math.round(delta);
    const other = at - delta;
    if (other >= low && other <= high) return Math.round(-delta);
    return at - low > high - at ? low - at : high - at;
  }
  const dx = offset(start.x, area.x, right, random() < 0.5 ? -horizontal : horizontal);
  const dy = offset(start.y, area.y, bottom, horizontal * slope);
  const length = Math.hypot(dx,dy);
  if (length < 24) return null;
  const duration = running ? runDuration : 250 * Math.max(4, Math.round(4 * length / speed));
  return { dx, dy, duration, direction: dx < 0 ? -1 : 1 };
}

function near(rect, cursor) {
  const gap = 30;
  return cursor.x >= rect.x - gap && cursor.x < rect.x + rect.width + gap &&
    cursor.y >= rect.y - gap && cursor.y < rect.y + rect.height + gap;
}

// Only one timeout exists. While resting, there is no frame loop or cursor polling.
function createWander({
  allowed, canRun = allowed, beforeWalk, bounds, workArea, cursor, move, pose, random = Math.random,
  now = () => performance.now(), schedule = setTimeout, cancel = clearTimeout,
  rest = () => 10000 + Math.floor(random() * 10001)
}) {
  let timer, trip;
  function stop() {
    if (timer != null) cancel(timer);
    timer = undefined;
    if (trip) {
      trip = undefined;
      pose(0);
    }
  }
  function refresh() {
    stop();
    if (allowed()) timer = schedule(walk,rest());
  }
  function walk() {
    timer = undefined;
    if (beforeWalk && allowed() && !near(bounds(),cursor()) && beforeWalk()) return;
    if (!begin()) refresh();
  }
  function begin(source,flock=false) {
    // A deliberate run may be requested when automatic wandering is off.
    // Keep checking its own permission for the whole trip, including frame 1.
    const running = source !== undefined;
    const permitted = running ? () => canRun(source) : allowed;
    if (trip || !permitted()) return false;
    const from = bounds();
    if (near(from,cursor())) return false;
    const plan = planWalk(from,workArea(from),random,running);
    if (!plan) return false;
    if(flock){
      if(Math.abs(plan.dx)<16)return false;
      plan.dx=Math.round(plan.dx*0.85);
      plan.dy=0;
      plan.duration=flockDuration;
    }
    // A requested run replaces the pending rest only once it can actually start.
    if (timer != null) cancel(timer);
    const start = now();
    trip = { from, plan, permitted, start, last:start, x:from.x, y:from.y, flock };
    pose(plan.direction * (flock ? 3 : running ? 2 : 1));
    timer = schedule(frame,32);
    return true;
  }
  function frame() {
    timer = undefined;
    if (!trip || !trip.permitted()) return stop();
    const t = now();
    // A suspended or stalled app should never jump across the desktop on resume.
    if (t - trip.last > 400) return refresh();
    trip.last = t;
    const {from, plan, start} = trip;
    const p = Math.min(1, (t - start) / plan.duration);
    // Short acceleration/deceleration with constant speed between the two.
    const ramp = 0.12;
    const eased = trip.flock ? flockProgress(t-start) : (p < ramp ? p*p/(2*ramp)
      : p > 1-ramp ? 1-ramp-(1-p)**2/(2*ramp) : p-ramp/2) / (1-ramp);
    const x = from.x + Math.round(plan.dx * eased);
    const y = from.y + Math.round(plan.dy * eased);
    if (near({...from,x,y},cursor())) return refresh();
    if (x !== trip.x || y !== trip.y) {
      trip.x = x;
      trip.y = y;
      move(x,y);
    }
    if (p >= 1) return refresh();
    timer = schedule(frame,Math.min(32, plan.duration - (t - start)));
  }
  return {
    refresh, stop, run: (source = 'auto') => begin(source),
    chicks: (source='auto') => begin(source,true),
    get walking() { return !!trip; },
    get direction() { return trip?.plan.direction ?? 0; }
  };
}

module.exports = { createWander, planWalk, flockProgress };

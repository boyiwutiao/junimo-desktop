'use strict';

// All display changes pass through #show. A task can display INPUT without
// becoming ordinary typing, so the current sprite alone never determines priority.
class PetMachine {
  #states;
  #onChange;
  #schedule;
  #cancel;
  #idleMs;
  #state;
  #hover = false;
  #task = null;
  #timer = null;
  #generation = 0;
  #destroyed = false;

  constructor({
    states, onChange, idleMs = 22000,
    setTimeout: schedule = (fn, ms) => setTimeout(fn, ms),
    clearTimeout: cancel = handle => clearTimeout(handle)
  }) {
    this.#states = states;
    this.#onChange = onChange;
    this.#schedule = schedule;
    this.#cancel = cancel;
    this.#idleMs = idleMs;
    this.setState('SLEEP');
  }

  get state() { return this.#state; }
  get busy() { return this.#task !== null; }

  // Manual menu changes intentionally replace the current task or feedback.
  setState(state) {
    if (this.#destroyed || typeof state !== 'string' || !Object.hasOwn(this.#states, state)) {
      return false;
    }
    if (state === 'THINKING' || state === 'LOADING') {
      return this.dispatch('request-start', { loading: state === 'LOADING' });
    }
    this.#task = null;
    if (state === 'SLEEP' || state === 'HOVER') this.#hover = state === 'HOVER';
    return this.#show(state);
  }

  dispatch(event, detail = {}) {
    if (this.#destroyed) return false;
    const id = detail?.id;
    switch (event) {
      case 'reset':
        if (id != null && this.#task?.id !== id) return false;
        return this.setState('SLEEP');
      case 'mouseenter':
      case 'mouseleave':
        // Keep the latest pointer location even during a protected state.
        this.#hover = event === 'mouseenter';
        if (this.state === 'HOVER' || this.state === 'SLEEP') {
          return this.#show(this.#base());
        }
        return true;
      case 'request-start': {
        if (id != null && this.#task?.id === id) return true;
        const phase = detail?.loading ? 'LOADING' : 'THINKING';
        this.#task = { id, phase, codex: detail?.source === 'codex' };
        return this.#show(phase);
      }
      case 'input':
        if (this.busy) {
          // Typing a follow-up in Codex overlays the active turn, never replaces it.
          if (!this.#task.codex || detail?.source !== 'codex') return false;
          if (id != null && id !== this.#task.id) return false;
          this.#task.phase = 'THINKING';
          return this.#show('INPUT', 900);
        }
        return this.state !== 'ERROR' && this.setState('INPUT');
      case 'request-progress':
      case 'request-success':
      case 'request-error':
        // Tagged completions must belong to the currently active request.
        if (id != null && this.#task?.id !== id) return false;
        if (event === 'request-progress') return this.busy; // Never restart the loop.
        if (this.state === 'ERROR') return false;
        if (event === 'request-error') return this.setState('ERROR');
        return this.setState(detail?.smile ? 'SUCCESS_SMILE' : 'SUCCESS_HEART');
    }

    if (this.busy || this.state === 'ERROR') return false;
    switch (event) {
      case 'click': return this.setState('QUESTION');
      case 'dblclick':
      case 'notification': return this.setState('NOTIFICATION');
      case 'special': return this.setState('SPECIAL');
      case 'idle-timeout': return this.setState('SLEEP');
      default: return false;
    }
  }

  #base() { return this.#hover ? 'HOVER' : 'SLEEP'; }

  #clearTimer() {
    // Invalidate callbacks that were already queued when the timer was cleared.
    this.#generation++;
    if (this.#timer !== null) this.#cancel(this.#timer);
    this.#timer = null;
  }

  #show(state, holdMs) {
    this.#clearTimer();
    const changed = this.#state !== state;
    this.#state = state;
    const config = this.#states[state];
    let delay = config.duration;
    if (this.busy) delay = holdMs ?? this.#states[this.#task.phase].duration;
    else if (state === 'HOVER') delay = this.#idleMs;
    else if (state === 'ERROR') delay = Math.max(delay, 1800);

    if (delay > 0) {
      const generation = this.#generation;
      this.#timer = this.#schedule(() => {
        if (generation !== this.#generation) return;
        this.#timer = null;
        if (this.busy) {
          this.#show(state === 'INPUT' ? this.#task.phase : 'INPUT');
        } else if (state === 'HOVER' || state === 'ERROR') {
          this.setState('SLEEP');
        } else {
          this.setState(config.next === 'BASE' ? this.#base() : config.next);
        }
      }, delay);
    }
    if (changed) this.#onChange(state);
    return true;
  }

  destroy() {
    this.#destroyed = true;
    this.#task = null;
    this.#clearTimer();
  }
}

if (typeof window !== 'undefined') window.PetMachine = PetMachine;
if (typeof module !== 'undefined' && module.exports) module.exports = PetMachine;

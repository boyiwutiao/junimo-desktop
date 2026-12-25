'use strict';

// The pet appears without activating. Windows includes the modifier bits
// with each mouse press on its shaped client area, even if Chromium misses it.
const WM_LBUTTONDOWN = 0x0201, WM_LBUTTONDBLCLK = 0x0203;
const MK_SHIFT = 0x04, MK_CONTROL = 0x08;

module.exports = function shortcuts({pet,windows,enabled,cancelGesture,openPanel}) {
  let pending;
  function cancel() {
    clearTimeout(pending);
    pending = null;
  }
  function open(page) {
    cancel();
    if (enabled() && (page==='chat' || page==='memos')) openPanel(page);
  }
  if (windows) {
    const down = wParam => {
      cancel();
      const bits = wParam.readUInt8(0);
      if (!(bits & (MK_SHIFT | MK_CONTROL)) || !enabled()) return;
      // Normal renderer IPC wins. Leave the native message handler before
      // creating a window and discard any stray unmodified press on fallback.
      pending = setTimeout(() => {
        pending = null;
        if (!enabled()) return;
        cancelGesture();
        openPanel(bits & MK_CONTROL ? 'memos' : 'chat');
      }, 80);
    };
    pet.hookWindowMessage(WM_LBUTTONDOWN,down);
    pet.hookWindowMessage(WM_LBUTTONDBLCLK,down);
    pet.on('hide',cancel);
    pet.once('closed',cancel);
  }
  return {open};
};

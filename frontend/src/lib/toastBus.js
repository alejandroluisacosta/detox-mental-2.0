/** Tiny pub/sub so any component can trigger the session toast without React context. */

let listener = null;

export function subscribeToast(fn) {
  listener = fn;
  return () => {
    listener = null;
  };
}

/**
 * @param {string} message
 * @param {{ durationMs?: number, action?: { label: string, onAction: () => void } }} [options]
 *   `durationMs`: how long the toast stays before fading out. `action`: one
 *   button (e.g. Undo) that runs `onAction` once and closes the toast.
 */
export function emitToast(message, options) {
  if (typeof message === "string" && listener) {
    listener(message, options);
  }
}

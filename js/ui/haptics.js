// Touch feedback is independent of sound and follows the live motion preference.
export function touchCommit(pointerType) {
  if (pointerType !== 'touch' || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try { globalThis.navigator?.vibrate?.(8); } catch { /* Optional hardware API. */ }
}

const media = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
export const reducedMotion = { matches: media?.matches ?? false };
media?.addEventListener('change', event => { reducedMotion.matches = event.matches; });

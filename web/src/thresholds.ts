/**
 * The two thresholds of the model. vite.config.ts reads them in artifact/model.json at build time and
 * writes the numbers here, so the page does not carry the model: it is only in the worker.
 */
declare const MODEL_THRESHOLDS: readonly [number, number];

/** At most 1% of the honest validation emails are over it, then at most 0.1%. */
export const [LOW, HIGH] = MODEL_THRESHOLDS;

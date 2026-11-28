// Runs the engine off the main thread so the page stays responsive.
import { rectify } from './engine/rectify.js';

let last = 0;
self.onmessage = (e) => {
  try {
    const result = rectify(e.data, {
      onProgress: (f) => {
        const now = Date.now();
        if (now - last > 80 || f >= 1) {
          last = now;
          self.postMessage({ type: 'progress', f });
        }
      },
    });
    self.postMessage({ type: 'done', result });
  } catch (err) {
    self.postMessage({ type: 'error', message: err.message || String(err) });
  }
};

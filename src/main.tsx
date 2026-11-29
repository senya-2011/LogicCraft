import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { BusyProvider } from './ui/BusyOverlay';
import { LOGO_CYCLE_MS } from './ui/logoAnimation.generated';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BusyProvider>
      <App />
    </BusyProvider>
  </React.StrictMode>,
);

/**
 * Loading splash (animated logo, see index.html). It stays until the app has finished loading
 * (libraries are ready) and then until the current animation cycle has played to the end, so the
 * animation is never cut off; a slow start simply plays more cycles. Then it fades into the app.
 */
const splash = document.getElementById('splash');
if (splash) {
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const ready = new Promise<void>((resolve) => {
    window.addEventListener('lc-ready', () => resolve(), { once: true });
    window.setTimeout(resolve, 30000); // never hang on the splash
  });
  void ready.then(() => {
    const played = splash.getAnimations({ subtree: true })[0]?.currentTime;
    const t = typeof played === 'number' ? played : performance.now() - ((window as unknown as { __splashStart?: number }).__splashStart ?? 0);
    const rest = calm ? 200 : LOGO_CYCLE_MS - (t % LOGO_CYCLE_MS);
    window.setTimeout(() => {
      splash.classList.add('hide');
      window.setTimeout(() => splash.remove(), 600);
    }, rest);
  });
}

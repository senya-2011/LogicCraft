import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

/**
 * Loading splash (animated logo, see index.html): it stays until one animation cycle has played
 * (the lamp lights up), then fades out so the app appears smoothly.
 */
const splash = document.getElementById('splash');
if (splash) {
  const started = (window as unknown as { __splashStart?: number }).__splashStart ?? 0;
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const minMs = calm ? 250 : 2000;
  const wait = Math.max(0, minMs - (performance.now() - started));
  window.setTimeout(() => {
    splash.classList.add('hide');
    window.setTimeout(() => splash.remove(), 600);
  }, wait);
}

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { captureRecoveryArrival } from './lib/recovery.js';
import './index.css';

/*
 * Take a password reset link out of the address bar before anything renders.
 *
 * A recovery link arrives as a token in the URL and whoever reads it first wins:
 * the lazy Supabase client would turn it into an ordinary session and the visitor
 * would land on a sign-in page wondering what happened. Capturing it here means
 * the app knows why they arrived, the token is out of the URL and the history, and
 * nothing else can replay it.
 */
captureRecoveryArrival();

const root = ReactDOM.createRoot(document.getElementById('root'));

root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);

// Tells the pre-mount splash in index.html that the app is alive.
window.__coflowMounted = true;

/*
 * Offline shell, registered after mount so it never competes with first paint and
 * only in a real build, where /sw.js exists and the stamp is known. Failures stay
 * silent: the app works without it.
 */
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const stamp = document.querySelector('meta[name="coflow-build"]')?.content;
    const url = stamp ? `/sw.js?b=${encodeURIComponent(stamp)}` : '/sw.js';
    navigator.serviceWorker.register(url).catch(() => undefined);
  });
}

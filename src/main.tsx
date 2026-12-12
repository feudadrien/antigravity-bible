/// <reference types="vite-plugin-pwa/client" />
import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './main.css';

const PRELOAD_RELOAD_KEY = 'rcn_preload_reload_ts';
const PRELOAD_COOLDOWN_MS = 15_000;
/** How often an open tab re-checks for a freshly deployed service worker. */
const SW_UPDATE_INTERVAL_MS = 30 * 60 * 1000;
/** Minimum spacing between update checks triggered by tab visibility changes. */
const SW_VISIBILITY_CHECK_COOLDOWN_MS = 60 * 1000;

/**
 * Fallback "new version" banner. With `registerType: 'autoUpdate'` the new worker activates
 * itself, so this only appears if activation is ever deferred. On phones/tablets (≤960px) it
 * docks to the TOP of the viewport so it can never hide behind the mobile nav, the audio mini
 * player, or the study FAB (the root cause of stale bundles lingering on mobile).
 */
function showSwUpdateToast(onReload: () => void) {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById('rcn-sw-update-toast');
  if (existing) return;

  const isCompact = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 960px)').matches;

  const banner = document.createElement('div');
  banner.id = 'rcn-sw-update-toast';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  Object.assign(banner.style, {
    position: 'fixed',
    left: '50%',
    ...(isCompact
      ? { top: 'calc(env(safe-area-inset-top, 0px) + 12px)', bottom: 'auto' }
      : { bottom: 'max(20px, env(safe-area-inset-bottom, 20px))' }),
    transform: 'translateX(-50%)',
    zIndex: 'var(--z-toast, 1000)',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '10px 14px 10px 16px',
    borderRadius: isCompact ? '14px' : '999px',
    background: 'var(--surface, #161E1B)',
    color: 'var(--ink, #E7ECE8)',
    border: '1px solid var(--line-control, #2A3531)',
    boxShadow: 'var(--shadow-lg, 0 16px 40px rgba(0, 0, 0, 0.28))',
    fontFamily: 'var(--sans, system-ui, sans-serif)',
    fontSize: '0.875rem',
    fontWeight: '500',
    maxWidth: 'calc(100vw - 32px)',
  });

  const label = document.createElement('span');
  label.textContent = 'New version available';
  label.style.whiteSpace = 'nowrap';

  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.textContent = 'Reload';
  Object.assign(reloadBtn.style, {
    border: 'none',
    borderRadius: '999px',
    padding: '10px 16px',
    minHeight: '44px',
    background: 'var(--primary, #22584B)',
    color: 'var(--primary-ink, #FFFFFF)',
    fontFamily: 'inherit',
    fontSize: '0.8125rem',
    fontWeight: '600',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  });
  reloadBtn.addEventListener('click', () => {
    reloadBtn.disabled = true;
    reloadBtn.textContent = 'Updating…';
    onReload();
  });

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.setAttribute('aria-label', 'Dismiss update notification');
  dismissBtn.textContent = '×';
  Object.assign(dismissBtn.style, {
    border: 'none',
    background: 'transparent',
    color: 'var(--muted, #8A948E)',
    fontSize: '1.25rem',
    lineHeight: '1',
    minWidth: '44px',
    minHeight: '44px',
    cursor: 'pointer',
  });
  dismissBtn.addEventListener('click', () => {
    banner.remove();
  });

  banner.append(label, reloadBtn, dismissBtn);
  document.body.appendChild(banner);
}

if (typeof window !== 'undefined') {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      showSwUpdateToast(() => {
        void updateSW(true);
      });
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      let lastCheck = Date.now();
      const checkForUpdate = () => {
        if (!navigator.onLine) return;
        lastCheck = Date.now();
        registration.update().catch(() => {
          /* offline or transient network failure — retry on the next tick */
        });
      };
      window.setInterval(checkForUpdate, SW_UPDATE_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (
          document.visibilityState === 'visible' &&
          Date.now() - lastCheck > SW_VISIBILITY_CHECK_COOLDOWN_MS
        ) {
          checkForUpdate();
        }
      });
    },
  });

  window.addEventListener('vite:preloadError', () => {
    try {
      const last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) || '0');
      const now = Date.now();
      if (!Number.isFinite(last) || now - last > PRELOAD_COOLDOWN_MS) {
        sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(now));
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

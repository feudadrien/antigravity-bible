/// <reference types="vite-plugin-pwa/client" />
import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './main.css';

const PRELOAD_RELOAD_KEY = 'rcn_preload_reload_ts';
const PRELOAD_COOLDOWN_MS = 15_000;

function showSwUpdateToast(onReload: () => void) {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById('rcn-sw-update-toast');
  if (existing) return;

  const banner = document.createElement('div');
  banner.id = 'rcn-sw-update-toast';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  Object.assign(banner.style, {
    position: 'fixed',
    left: '50%',
    bottom: 'max(20px, env(safe-area-inset-bottom, 20px))',
    transform: 'translateX(-50%)',
    zIndex: 'var(--z-toast, 1000)',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '10px 14px 10px 16px',
    borderRadius: '999px',
    background: 'var(--surface, #161E1B)',
    color: 'var(--ink, #E7ECE8)',
    border: '1px solid var(--line, #2A3531)',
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
    padding: '6px 14px',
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
    fontSize: '1.125rem',
    lineHeight: '1',
    padding: '2px 6px',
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
    onNeedRefresh() {
      showSwUpdateToast(() => {
        void updateSW(true);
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

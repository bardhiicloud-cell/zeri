import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './styles/aura.css';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { initializeTheme } from './lib/themePreference.ts';
import { installApiFetch } from './lib/apiBase.ts';
import { ensureTranslationTables } from './lib/dt.ts';
import { readStoredLanguage } from './lib/languageConstants.ts';
import { parseLocalePath } from './lib/seo.ts';

// Before anything renders: every fetch('/api/...') goes to the API host.
installApiFetch();
initializeTheme();

// Recover gracefully when an open tab tries to lazy-load a hashed chunk that was
// replaced by a new deployment (at most one automatic reload every 30 seconds).
window.addEventListener('vite:preloadError', (event) => {
  try {
    const key = 'zeri_chunk_reload_at';
    const last = Number(sessionStorage.getItem(key) || '0');
    if (Date.now() - last > 30_000) {
      event.preventDefault();
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  } catch {
    // sessionStorage unavailable; let ErrorBoundary present the reload button
  }
});

const legacyHashRoute = window.location.hash.slice(1);
if (legacyHashRoute.startsWith('/')) {
  window.history.replaceState(window.history.state, '', legacyHashRoute);
}

function mount() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
}

// A visitor in another language gets the translation tables before the first
// paint, so the page never flashes Albanian first. Albanian (the default)
// resolves instantly and the tables are never downloaded. A failed fetch must
// not block the app: it simply stays in Albanian until the context retries.
const urlLanguage = parseLocalePath(window.location.pathname).language;
const initialLanguage = urlLanguage !== 'sq' ? urlLanguage : readStoredLanguage();
ensureTranslationTables(initialLanguage).catch(() => undefined).finally(mount);

// Installable app + offline fallback + instant deploy refresh so returning visitors
// never stay stuck on stale cached bundles after a new release goes live.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    try {
      const key = 'zeri_sw_reloaded_at';
      const last = Number(sessionStorage.getItem(key) || '0');
      if (Date.now() - last < 15_000) return;
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      // sessionStorage unavailable
    }
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        void reg.update();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void reg.update();
          }
        });
      })
      .catch(() => {
        /* installability is an enhancement; the site works without it */
      });
  });
}

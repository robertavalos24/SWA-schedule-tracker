import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { BUILD_ID } from './components/Header.tsx';
import { ToastProvider } from './contexts/ToastContext.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import './index.css';
import { registerSW } from 'virtual:pwa-register';

// One-time stale runtime cache sweep whenever BUILD_ID advances so returning browsers never
// execute outdated JS chunks against updated Firestore security rules.
if (typeof window !== 'undefined') {
  try {
    const prevBuild = window.localStorage.getItem('swa_last_build_id');
    if (prevBuild !== BUILD_ID) {
      window.localStorage.setItem('swa_last_build_id', BUILD_ID);
      if ('caches' in window && prevBuild !== null) {
        window.caches
          .keys()
          .then((names) => {
            for (const name of names) {
              if (!name.includes('fonts-cache')) {
                window.caches.delete(name).catch(() => {});
              }
            }
          })
          .catch(() => {});
      }
    }
  } catch {}
}

// Register PWA service worker for offline caching and Home Screen execution in production,
// and unregister any stale development service worker on dev previews.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const registration of registrations) {
          registration.unregister();
        }
      })
      .catch(() => {});
  } else {
    let swRegistration: ServiceWorkerRegistration | undefined;
    let isReloading = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!isReloading) {
        isReloading = true;
        window.location.reload();
      }
    });

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        updateSW(true);
      },
      onRegisteredSW(_swUrl, registration) {
        swRegistration = registration;
        if (registration) {
          registration.update().catch(() => {});
          // Periodically check for newly published builds every 5 minutes while open
          window.setInterval(() => {
            registration.update().catch(() => {});
          }, 5 * 60 * 1000);
        }
      },
    });

    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible') {
        try {
          const reg = swRegistration || (await navigator.serviceWorker.getRegistration());
          if (reg) {
            await reg.update();
            if (reg.waiting) {
              await updateSW(true);
              if (!isReloading) {
                isReloading = true;
                window.location.reload();
              }
            }
          }
        } catch {
          // Ignore transient offline errors during SW update check
        }
      }
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <ToastProvider>
        <App />
      </ToastProvider>
    </ErrorBoundary>
  </StrictMode>
);

/**
 * Application Entry Point
 * 
 * This file initializes the React application and mounts it to the DOM.
 * Also registers the service worker for PWA functionality.
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import DesignGallery from './pages/DesignGallery';
import { SiteGate } from './site';
import { applyTheme, getStoredTheme } from './theme';
import './index.css';

// index.html already set data-theme before paint; this also syncs the browser theme-color
applyTheme(getStoredTheme());

// /?design shows the component gallery instead of the app (for checking the design system)
const showGallery = new URLSearchParams(window.location.search).has('design');

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      {showGallery ? <DesignGallery /> : <SiteGate><App /></SiteGate>}
    </ErrorBoundary>
  </React.StrictMode>
);

// Register Service Worker for PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/service-worker.js')
      .then((registration) => {
        console.log('[PWA] Service Worker registered:', registration.scope);
        
        // Check for updates periodically
        setInterval(() => {
          registration.update();
        }, 60000); // Check every minute
        
        // Listen for updates
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              console.log('[PWA] New service worker available');
              // Could show a notification to user about update
            }
          });
        });
      })
      .catch((error) => {
        console.error('[PWA] Service Worker registration failed:', error);
      });
  });
}


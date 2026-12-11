import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles/app.css';
import { ensureBootstrap } from './services/db';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('لم يتم العثور على عنصر تشغيل التطبيق');
const root = createRoot(rootElement);
const basePath = new URL(import.meta.env.BASE_URL, window.location.href).pathname.replace(/\/+$/, '') || '/';

// Mount the application immediately. Database setup must never block the first screen.
root.render(
  <React.StrictMode>
    <BrowserRouter basename={basePath}>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);

// Initialize the local database in the background and report failures visibly in the console.
ensureBootstrap().catch((error) => {
  console.error('Database bootstrap failed:', error);
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((error) => {
    console.warn('Service worker registration skipped:', error);
  });
}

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

root.render(<div className="center" role="status">جاري تشغيل النجاح لإدارة الصيدليات...</div>);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((error) => console.warn('Service worker registration skipped:', error));
}

// Never leave the user on a blank page if local database initialization is slow.
const bootstrapTimeout = new Promise<never>((_, reject) =>
  window.setTimeout(() => reject(new Error('تأخرت تهيئة قاعدة البيانات المحلية')), 10000),
);

Promise.race([ensureBootstrap(), bootstrapTimeout])
  .catch((error) => console.error('Database bootstrap:', error))
  .finally(() => {
    root.render(
      <React.StrictMode>
        <BrowserRouter basename={basePath}>
          <App />
        </BrowserRouter>
      </React.StrictMode>,
    );
  });

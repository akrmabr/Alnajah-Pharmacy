import React from 'react'; import { createRoot } from 'react-dom/client'; import { BrowserRouter } from 'react-router-dom'; import App from './App'; import './styles/app.css'; import { ensureBootstrap } from './services/db';
const basePath = new URL(import.meta.env.BASE_URL, window.location.href).pathname.replace(/\/+$/, '') || '/';
if('serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(()=>undefined);
ensureBootstrap().catch(console.error).finally(()=>createRoot(document.getElementById('root')!).render(<React.StrictMode><BrowserRouter basename={basePath}><App/></BrowserRouter></React.StrictMode>));

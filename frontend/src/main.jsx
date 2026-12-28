import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

if (!GOOGLE_CLIENT_ID) {
  // Surface the misconfiguration loudly -- sign-in can't work without it.
  console.error(
    'VITE_GOOGLE_CLIENT_ID is not set. Add it to frontend/.env.local (or .env.production) and restart.'
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

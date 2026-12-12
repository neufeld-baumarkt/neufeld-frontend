// src/main.jsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';

import App from './App.jsx';
import InactivityGuard from './components/InactivityGuard.jsx';
import { retireDashboardNotifications } from './lib/retireDashboardNotifications.mjs';
import './index.css';

function AppStartup() {
  React.useLayoutEffect(() => {
    document.getElementById('app-startup')?.remove();
  }, []);

  return null;
}

void retireDashboardNotifications();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
      <AppStartup />
      <InactivityGuard />

      {/* Globaler Toaster (muss im Root gemountet sein, sonst erscheinen keine Toasts) */}
      <Toaster
        position="top-right"
        reverseOrder={false}
        gutter={10}
        containerStyle={{ zIndex: 999999 }}
      />
    </BrowserRouter>
  </React.StrictMode>
);

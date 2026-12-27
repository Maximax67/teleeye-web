import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './App';
import { applyLegacyRedirect } from './lib/router';
import { initAuthSession } from './stores/auth';
import { initSettings } from './stores/settings';

applyLegacyRedirect();
initSettings();
initAuthSession();

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

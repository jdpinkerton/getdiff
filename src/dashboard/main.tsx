import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { networkMonitor } from '@/shared/networkMonitor';
import { App } from './App';
import './index.css';

// Initialize zero-trust network runtime monitor
networkMonitor.init();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

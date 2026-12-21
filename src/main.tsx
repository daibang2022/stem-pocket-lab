import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installDiagnostics } from './core/diagnostics';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Thiếu #root trong index.html');

installDiagnostics();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { WebErrorBoundary } from './components/WebErrorBoundary';
import { applyOwnerWebThemeVariables } from './theme';
import './index.css';

applyOwnerWebThemeVariables();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WebErrorBoundary appName="Trimly Owner Portal">
      <App />
    </WebErrorBoundary>
  </React.StrictMode>
);

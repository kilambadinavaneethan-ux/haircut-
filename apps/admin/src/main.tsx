import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { WebErrorBoundary } from './components/WebErrorBoundary';
import { applyAdminWebThemeVariables } from './theme';
import './index.css';

applyAdminWebThemeVariables();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WebErrorBoundary appName="Trimly Admin Console">
      <App />
    </WebErrorBoundary>
  </React.StrictMode>
);

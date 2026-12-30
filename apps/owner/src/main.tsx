import { DashboardEntry } from '../../dashboard-shared/DashboardEntry';
import { configureAppSupabaseClient, getStorageNamespace } from '@quickcut/shared';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { WebErrorBoundary } from './components/WebErrorBoundary';
import { applyOwnerWebThemeVariables } from './theme';
import './index.css';

applyOwnerWebThemeVariables();

configureAppSupabaseClient(getStorageNamespace('owner-web'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WebErrorBoundary appName="Trimmly Owner Portal">
      <DashboardEntry role="owner">
        <App />
      </DashboardEntry>
    </WebErrorBoundary>
  </React.StrictMode>
);

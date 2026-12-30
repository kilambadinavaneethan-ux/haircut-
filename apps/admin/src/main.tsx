import { DashboardEntry } from '../../dashboard-shared/DashboardEntry';
import { configureAppSupabaseClient, getStorageNamespace } from '@quickcut/shared';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { WebErrorBoundary } from './components/WebErrorBoundary';
import { applyAdminWebThemeVariables } from './theme';
import './index.css';

applyAdminWebThemeVariables();

configureAppSupabaseClient(getStorageNamespace('admin-web'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WebErrorBoundary appName="Trimmly Admin Console">
      <DashboardEntry role="admin">
        <App />
      </DashboardEntry>
    </WebErrorBoundary>
  </React.StrictMode>
);

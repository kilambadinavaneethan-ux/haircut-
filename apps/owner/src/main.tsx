import { finishGoogleOwner } from './services/googleOwner';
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

const root = ReactDOM.createRoot(document.getElementById('root')!);
const query = new URLSearchParams(window.location.search);
if (window.location.pathname === '/auth/callback' && (query.has('code') || query.has('error'))) {
  root.render(<p role="status">Checking your salon owner account…</p>);
  finishGoogleOwner()
    .then(() => window.location.replace('/'))
    .catch(() => window.location.replace('/?google=failed'));
} else
  root.render(
    <React.StrictMode>
      <WebErrorBoundary appName="Trimmly Owner Portal">
        <DashboardEntry role="owner">
          <App />
        </DashboardEntry>
      </WebErrorBoundary>
    </React.StrictMode>
  );

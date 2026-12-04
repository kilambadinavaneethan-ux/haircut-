import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { applyOwnerWebThemeVariables } from './theme';
import './index.css';

applyOwnerWebThemeVariables();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

import React from 'react';
import ReactDOM from 'react-dom/client';
import { GatePage } from './pages/GatePage';
import './styles/theme.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GatePage />
  </React.StrictMode>,
);

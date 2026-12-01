import React from 'react';
import ReactDOM from 'react-dom/client';
import { PlayPage } from './pages/PlayPage';
import './styles/theme.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PlayPage />
  </React.StrictMode>,
);

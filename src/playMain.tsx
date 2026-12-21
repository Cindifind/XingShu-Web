import { LoginEntry } from './components/LoginEntry';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { PlayPage } from './pages/PlayPage';
import './styles/theme.css';
import './styles/arena.css';
import './styles/arenaHud.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LoginEntry><PlayPage /></LoginEntry>
  </React.StrictMode>,
);

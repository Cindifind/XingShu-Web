import { createContext, useEffect, useState } from 'react';

export const ReducedMotion = createContext(false);
export function motionKey(heroId?: number, useAdorn?: number) {
  return heroId === 130 && Number(useAdorn) === 100130002 ? '130-max' : String(heroId);
}
const key = 'xingshu.arena.motion';
const query = matchMedia('(prefers-reduced-motion: reduce)');

export function useArenaMotion() {
  const [mode, setMode] = useState(() => {
    const override = new URLSearchParams(location.search).get('motion');
    if (override === 'on' || override === 'off') return override;
    try {
      const saved = localStorage.getItem(key);
      if (saved === 'on' || saved === 'off') return saved;
    } catch { /* Storage can be unavailable in private browsing. */ }
    return 'system';
  });
  const [system, setSystem] = useState(query.matches);
  useEffect(() => {
    const change = () => setSystem(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);

  function changeMode(next: string) {
    setMode(next);
    try { localStorage.setItem(key, next); } catch { /* Keep the in-memory setting. */ }
    const url = new URL(location.href);
    if (url.searchParams.has('motion')) {
      url.searchParams.delete('motion');
      history.replaceState(history.state, '', url);
    }
  }
  return { mode, reduced: mode === 'system' ? system : mode === 'off', changeMode };
}

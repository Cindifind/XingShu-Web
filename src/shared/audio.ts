import { assetUrl } from './config';

const key = 'xingshu.audio.v1';
const defaults = { music: 32, effects: 55, muted: false };
type Settings = typeof defaults;
function load(): Settings {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    const level = (n: number, fallback: number) => Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : fallback;
    return { music: level(value.music, defaults.music), effects: level(value.effects, defaults.effects), muted: value.muted === true };
  } catch { return defaults; }
}
let settings = load();
const listeners = new Set<() => void>();
export const audioSettings = () => settings;
export function subscribeAudio(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
const music = new Map<number, HTMLAudioElement>();
const effects = new Set<HTMLAudioElement>();
let current = 0;
let unlocked = false;
let mounted = false;
function stopEffects() {
  for (const sound of effects) sound.pause();
  effects.clear();
}
function sync() {
  const audible = mounted && !document.hidden && !settings.muted && unlocked;
  if (!audible || !settings.effects) stopEffects();
  else for (const sound of effects) sound.volume = settings.effects / 100;
  for (const [id, track] of music) {
    if (!audible || !settings.music || id !== current) track.pause();
  }
  if (!audible || !settings.music || !current) return;
  let track = music.get(current);
  if (!track) {
    track = new Audio(assetUrl('audio/bgm-' + current + '.mp3'));
    track.loop = true;
    music.set(current, track);
  }
  track.volume = settings.music / 100;
  if (track.paused) void track.play().catch(() => { /* 浏览器拒绝自动播放时，下次交互重试 */ });
}
export function updateAudio(value: Partial<Settings>) {
  settings = {...settings, ...value};
  try { localStorage.setItem(key, JSON.stringify(settings)); } catch { /* 当前页面继续使用 */ }
  sync();
  listeners.forEach(fn => fn());
}

let scene = 1020;
let battle = 0;
export function setScene(id: number) {
  scene = id;
  switchTrack();
}
export function setBattle(active: boolean, track = 107) {
  battle = active ? track : 0;
  switchTrack();
}
function switchTrack() {
  const next = battle || scene;
  if (current === next) return;
  // 战斗占用独立音轨，保留地图播放位置。离开场景即释放旧音轨。
  for (const [id, track] of music) {
    if (id === next || id === scene) continue;
    track.pause();
    music.delete(id);
  }
  current = next;
  sync();
}

export function playSound(id: number) {
  if (!mounted || !unlocked || document.hidden || settings.muted || !settings.effects) return;
  if (effects.size >= 8) {
    const first = effects.values().next().value;
    if (first) { first.pause(); effects.delete(first); }
  }
  const sound = new Audio(assetUrl('audio/fx-' + id + '.mp3'));
  const done = () => { effects.delete(sound); };
  sound.onended = sound.onerror = done;
  sound.volume = settings.effects / 100;
  effects.add(sound);
  void sound.play().catch(done);
}

export function mountAudio() {
  mounted = true;
  const activate = () => {
    if (!unlocked || music.get(current)?.paused) { unlocked = true; sync(); }
  };
  const click = (e: MouseEvent) => {
    activate();
    const button = e.target instanceof Element ? e.target.closest('button') : null;
    if (!button || button.disabled || button.closest('.xs-audio')) return;
    if (button.matches('.mk-confirm')) playSound(button.closest('.mk-relic') ? 34 : 11);
    else if (button.matches('.arena-card')) playSound(button.classList.contains('unavailable') ? 2 : 12);
    else if (button.matches('.tp-panel footer button:not(.tp-ok),.pk-eye')) playSound(13);
    else if (button.matches('.arena-menu')) playSound(5);
    else playSound(1);
  };
  const storage = (e: StorageEvent) => {
    if (e.key === key) { settings = load(); sync(); listeners.forEach(fn => fn()); }
  };
  document.addEventListener('pointerdown', activate, true);
  document.addEventListener('keydown', activate, true);
  document.addEventListener('click', click, true);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('storage', storage);
  if (navigator.userActivation?.hasBeenActive) activate();
  sync();
  return () => {
    mounted = false;
    sync();
    music.clear();
    current = 0;
    document.removeEventListener('pointerdown', activate, true);
    document.removeEventListener('keydown', activate, true);
    document.removeEventListener('click', click, true);
    document.removeEventListener('visibilitychange', sync);
    window.removeEventListener('storage', storage);
  };
}

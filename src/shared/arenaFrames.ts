import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const frameRates = [30, 60, 90, 120] as const;
type FrameRate = typeof frameRates[number];
const storageKey = 'xingshu.arena.fps';

export function useFrameRate() {
  const [fps, setFps] = useState<FrameRate>(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      return frameRates.find(rate => rate === saved) ?? 60;
    } catch { return 60; }
  });
  function changeFps(rate: FrameRate) {
    setFps(rate);
    try { localStorage.setItem(storageKey, String(rate)); } catch { /* Session only */ }
  }
  return { fps, changeFps };
}

// Quantize CSS animation progress without stretching the animation or its delays.
// Native video and animated images keep their authored timestamps.
export function useArenaFrames(fps: FrameRate) {
  const arena = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = arena.current;
    if (!root) return;
    const seen = new WeakSet<Animation>();
    function apply(animation: Animation) {
      if (seen.has(animation) || !(animation.effect instanceof KeyframeEffect)) return;
      const duration = animation.effect.getTiming().duration;
      if (typeof duration !== 'number' || !duration || !Number.isFinite(duration)) return;
      const steps = Math.max(1, Math.round(duration * fps / 1000));
      animation.effect.updateTiming({ easing: 'steps(' + steps + ', end)' });
      seen.add(animation);
    }
    function start(event: Event) {
      if (event.target instanceof Element) event.target.getAnimations().forEach(apply);
    }
    root.getAnimations({ subtree: true }).forEach(apply);
    root.addEventListener('animationstart', start);
    root.addEventListener('transitionrun', start);
    return () => {
      root.removeEventListener('animationstart', start);
      root.removeEventListener('transitionrun', start);
    };
  }, [fps]);
  return arena;
}

// Coalesce pointer events into a single compositor transform per chosen frame.
export function useBoardPan(fps: FrameRate) {
  const plane = useRef<HTMLDivElement>(null);
  const pan = useRef({x: 0, y: 0});
  const frame = useRef(0);
  const next = useRef(0);
  const reset = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = next.current = 0;
    pan.current = {x: 0, y: 0};
    plane.current?.style.removeProperty('transform');
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function move(x: number, y: number) {
    pan.current = {x, y};
    if (frame.current) return;
    const interval = 1000 / fps;
    function render(now: number) {
      if (now + 0.5 < next.current) {
        frame.current = requestAnimationFrame(render);
        return;
      }
      frame.current = 0;
      next.current = (now - next.current >= interval ? now : next.current) + interval;
      const point = pan.current;
      if (plane.current) plane.current.style.transform = 'translate(' + point.x * 100 + '%, ' + point.y * 100 + '%)';
    }
    frame.current = requestAnimationFrame(render);
  }
  return { plane, pan, move, reset };
}

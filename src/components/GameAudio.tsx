import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { GameSnapshot } from '../shared/api';
import { mountAudio, setScene, audioSettings, subscribeAudio, updateAudio, playSound } from '../shared/audio';
import music from '../shared/music.json';
import '../styles/audio.css';

const scenes: Record<string,number> = music;

export function useGameAudio(game?: GameSnapshot | null, scene?: string, preview = false) {
  const track = preview || game?.state === 25
    ? scenes[scene || ''] || scenes[game?.mapKey || ''] || scenes[game?.mapId || 0] || 103
    : game?.state === 10 || game?.state === 15 || game?.state === 20 ? 1025 : game?.roomId ? 1024 : 1020;
  useEffect(mountAudio, []);
  useEffect(() => setScene(track), [track]);
  const previous = useRef(game);
  useEffect(() => {
    const before = previous.current;
    previous.current = game;
    if (!game || !before || game.roomId !== before.roomId || game.state !== 25) return;
    const me = game.myPlayerId;
    if (me && game.curPlayerId === me && (before.curPlayerId !== me || before.round !== game.round)) playSound(26);
    if (before.state !== 25) return;
    if (game.lastDice && (game.lastDice.seq != null ? game.lastDice.seq !== before.lastDice?.seq
      : JSON.stringify(game.lastDice) !== JSON.stringify(before.lastDice))) playSound(8);
    const now = game.players?.find(p => p.id === me);
    const old = before.players?.find(p => p.id === me);
    if (!now || !old) return;
    if (now.gold != null && old.gold != null && now.gold > old.gold) playSound(207);
    if (now.hp != null && old.hp != null && now.hp !== old.hp && !game.battle && !before.battle)
      playSound(now.hp > old.hp ? 213 : 211);
    if (now.useCardNum != null && now.useCardNum > (old.useCardNum ?? 0)) playSound(4);
  }, [game]);
}

export function AudioSettings() {
  const settings = useSyncExternalStore(subscribeAudio, audioSettings);
  return <fieldset className="xs-audio">
    <legend>声音设置</legend>
    <button type="button" aria-pressed={settings.muted} onClick={() => {
      updateAudio({muted: !settings.muted});
      if (settings.muted) playSound(1);
    }}>{settings.muted ? <VolumeX size={18}/> : <Volume2 size={18}/>}
      {settings.muted ? '已静音' : '静音'}</button>
    {(['music','effects'] as const).map(channel => <label key={channel}>
      {channel === 'music' ? '背景音乐' : '游戏音效'}
      <input type="range" min="0" max="100" value={settings[channel]}
        onChange={e => updateAudio({[channel]: e.target.valueAsNumber})}
        onPointerUp={() => channel === 'effects' && playSound(1)} />
      <output>{settings[channel]}%</output>
    </label>)}
  </fieldset>;
}

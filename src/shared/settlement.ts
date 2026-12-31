import type { GameSnapshot } from './api';

// GameFinishS2C has no Room payload. The last room snapshot can still be RUNNING.
export function isSettled(game: Pick<GameSnapshot, 'roomId' | 'state' | 'gameFinish'>) {
  const {roomId, state, gameFinish} = game;
  return roomId > 0 && (state === 30 || (state === 25 && !!gameFinish &&
    (!gameFinish.roomId || gameFinish.roomId === roomId)));
}

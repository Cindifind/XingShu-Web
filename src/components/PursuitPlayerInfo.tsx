import { skinFor } from '../shared/wardrobe';
import type { GamePlayerSnapshot } from '../shared/api';
import { assetUrl } from '../shared/config';
import photos from '../shared/hudPhotos.json';

const hud = (id: string) => assetUrl('art/hud/' + id + '.webp');
const profilePhotos: Record<string, string> = photos;
function playerPortrait(p: GamePlayerSnapshot) {
  const id = Number(p.heroId);
  return skinFor(id,p.useAdorn)?.photo || skinFor(id,p.standingPainting)?.photo || profilePhotos[id];
}

const colors = ['#ff4b50', '#aff337', '#4ca7ff', '#ffbf2d'];
export function seatColor(index: number) {
  return { '--seat': colors[index % colors.length] } as React.CSSProperties;
}


export function PlayerInfo({p, seat, name, fallback, children}: {
  p: GamePlayerSnapshot; seat: number; name: string; fallback?: React.ReactNode; children?: React.ReactNode;
}) {
  const star = p.star ?? 0;
  const photo = playerPortrait(p);
  return <>
    <span className="arena-face">
      {photo ? <img className="arena-profile-photo" src={hud(photo)} alt="" draggable={false}/> : fallback ?? <span>P{seat+1}</span>}
    </span>
    {children}
    <span className="arena-seat" aria-label={`第${seat+1}位`}>{['1st','2nd','3rd','4th'][seat] ?? seat+1}</span>
    <span className="arena-hp"><b>{p.hp ?? '?'}</b>/{p.maxHp ?? '?'}</span>
    <span className="arena-name" style={{backgroundImage:`url(${hud('name')})`}}>{name}</span>
    <span className="arena-money" style={{borderImageSource:`url(${hud('bar')})`}}>
      <i className="arena-bar-fill" style={{maskImage:`url(${hud('dots-0')})`}}/>
      <i className="arena-bar-edge" style={{borderImageSource:`url(${hud('bar-edge')})`}}/>
      <img src={assetUrl('art/market/coin.webp')} alt="星币"/><b>{p.gold ?? 0}</b>
      <span aria-label={`${star} 颗星`}>
        {[1, 2, 3].map(k => <img key={k} src={hud(k <= star ? 'star-'+(seat%4) : 'star-empty')} alt=""/>)}
        {star > 3 && <b>×{star}</b>}
      </span>
    </span>
  </>;
}

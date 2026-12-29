import ready from './readyMotion.json';
import catalog from './skins.json';
import { assetUrl } from './config';

type Skin = {
  hero: number; name: string; default: boolean; photo: string; card?: boolean;
  fight?: Record<string,string>; attackMs?: number;
  clips?: Record<string, {file: string; ms: number}>;
};
const skins: Record<number, Skin> = catalog;
export function skinFor(hero?: number, item?: number) {
  const skin = item ? skins[item] : undefined;
  return skin && skin.hero === hero ? skin : undefined;
}
export function skinCard(hero?: number, item?: number) {
  const s = skinFor(hero,item);
  if (!s || s.default) return undefined;
  return assetUrl(s.card ? 'art/skins/'+item+'.webp' : 'art/hud/'+s.photo+'.webp');
}
export function wardrobe(hero: number, owned: number[] = []) {
  return Object.entries(skins).filter(([,s]) => s.hero === hero)
    .map(([id,s]) => ({...s,id:Number(id),owned:s.default || owned.includes(Number(id))}))
    .sort((a,b)=>Number(b.owned)-Number(a.owned) || a.id-b.id);
}

const readyAssets: Record<string,{portrait?:boolean;walk?:boolean}> = ready;
export function readyArt(hero:number, item?:number) {
  const skin = skinFor(hero,item);
  const key = String(skin && !skin.default ? item : hero);
  const assets = readyAssets[key];
  return {
    paint: assets?.portrait ? assetUrl('art/ready/'+key+'.webp')
      : skinCard(hero,item) ?? assetUrl('art/pick/card'+hero+'.webp'),
    walk: assets?.walk ? assetUrl('art/ready/'+key+'-walk.webp') : undefined,
  };
}

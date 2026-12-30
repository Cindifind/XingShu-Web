import type {GamePlayerSnapshot} from './api';
import positions from './landPositions.json';
import data from './stride.json';
import {skinFor} from './wardrobe';

export type Sheet={meta:number[];file:string;ends:number[];cols:number;rows:number};
type Actor=Pick<GamePlayerSnapshot,'heroId'|'useAdorn'|'standingPainting'|'buffs'|'activeSkillId'|'lastSkillId'|'pveTalentId'>;
const actors:Record<string,Partial<Record<string,Sheet>>>=data.actors;
const speeds:Record<number,number>=data.speed;
const skillBuffs:Record<number,number>=data.buffs;
const maps:Record<string,Record<number,number[]>>=positions;

export function strideSet(hero?:number,item?:number){
  if(!hero)return;
  return (item && skinFor(hero,item) && actors[item]) || actors[hero];
}
export function gait(actor?:Actor){
  const buffs=Object.values(actor?.buffs??{}).map(b=>b.buffId);
  const hero=actor?.heroId;
  const item=skinFor(hero,actor?.useAdorn)?actor?.useAdorn:actor?.standingPainting;
  const active=actor?.activeSkillId;
  const special=(hero===305 || (hero===119 && item===100119005)) &&
    (active && skillBuffs[active] ? buffs.includes(skillBuffs[active]) :
      Object.entries(skillBuffs).some(([id,buff])=>Math.floor(Number(id)/100)===hero && buffs.includes(buff)));
  return {special,addition:hero===117 && buffs.includes(1170102)?1.5:1};
}

export type Facing={mirror:boolean;front:boolean};
export const neutral:Facing={mirror:false,front:true};
export function initialFacing(scene:string|undefined,p:GamePlayerSnapshot|undefined,node=p?.nodeId):Facing{
  return travel(scene,p?.backNodeId,node,1,1)??travel(scene,p?.frontNodeIds?.[0],node,1,1)??neutral;
}
export function moveSpeed(type?:number){return speeds[type??0]??1}

// CharacterMove.GetDirection and GetWalkDirection operate in Unity world space.
// In the Three.js scene the Z coordinate is negated only after this calculation.
export function travel(scene:string|undefined,from:number|undefined,to:number|undefined,speed:number,addition:number){
  if(!scene || from==null || to==null || from===to)return;
  const lands=maps[scene];
  const a=lands?.[from],b=lands?.[to];
  if(!a || !b)return;
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
  const distance=Math.hypot(dx,dy,dz);
  if(!distance)return;
  const x=dx/distance,z=dz/distance;
  const mirror=Math.abs(Math.abs(x)-Math.abs(z))<.1?x>0:x+z>0;
  const front=Math.abs(x-z)<.1?z>0:x-z>=0;
  return {mirror,front,duration:distance*1000/(100*speed*addition)};
}


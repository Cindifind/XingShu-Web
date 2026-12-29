import { useState } from 'react';
import { ChevronLeft, ChevronRight, Heart, Star, Coins } from 'lucide-react';
import type { GamePlayerSnapshot, HeroSkillInfo } from '../shared/api';
import type { TargetCandidateChip } from './CardDock';
import { assetUrl } from '../shared/config';
import { BuffIcon, buffLabel, statuses } from './Buffs';
import profiles from '../shared/playerProfiles.json';
import chips from '../shared/chipIcons.json';
import { chipTone } from '../shared/chipQuality';
import { skinCard } from '../shared/wardrobe';
import '../styles/playerInfo.css';

type Skill = HeroSkillInfo & { description?: string };
const heroes: Record<string, { name: string; title?: string; skills: Skill[]; pveSkills?: Skill[] }> = profiles;
const tokens: Record<string, { name:string; desc:string; quality:number; qualityName:string; icon:string|null }> = chips;
const metrics = [['killCount','击倒次数'],['totalDie','倒下次数'],['totalDamage','造成伤害'],['totalInjured','受到伤害'],['treatmentScore','治疗量']];
const art = (name:string) => assetUrl('art/player/'+name+'.webp');
const plain = (text = '') => text.replace(/\[\/?(?:color|Astral)[^\]]*\]|<[^>]*>/gi,'');
type Props = {
  player: GamePlayerSnapshot; players: GamePlayerSnapshot[]; myId?: number;
  onSelect: (id:number)=>void; skills: Skill[]; activeId:number; pve:boolean; preview:boolean;
  monsterCount:number; cardName:(id?:number)=>string;
  target?: TargetCandidateChip; onTarget:(target:TargetCandidateChip)=>void;
};

export function PlayerInfo({player:p,players,myId,onSelect,skills,activeId,pve,preview,monsterCount,cardName,target,onTarget}:Props) {
  const [tab,setTab] = useState('属性');
  const [buffId,setBuffId] = useState<number>();
  const [selectedChip,setChipIndex] = useState(0);
  const pos = players.indexOf(p);
  const hero = heroes[String(p.heroId)];
  const name = p.heroName || hero?.name || p.nick || '角色';
  const hand = p.cards ?? p.hand ?? [];
  const buffs = statuses(p);
  const buff = buffs.find(b=>b.id===buffId) ?? buffs[0];
  const base = pve && hero?.pveSkills?.length ? hero.pveSkills : hero?.skills ?? [];
  const list: Skill[] = skills.length ? skills : p.skills?.length ? p.skills : base;
  const relics = p.relics ?? (preview && pve ? [50001,50002,50003,50010,50013,50005,50006,50007,50008,50009,50004] : []);
  const chipIndex = selectedChip < relics.length ? selectedChip : 0;
  const page = Math.floor(chipIndex/10);
  const chip = tokens[relics[chipIndex]];
  const switchBy = (n:number) => {
    setChipIndex(0);
    setBuffId(undefined);
    onSelect(players[(pos+n+players.length)%players.length].id);
  };
  return <section className="pi" aria-label="角色详情">
    <nav>{['属性','技能'].map(t=><button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}
      <div className="pi-switch">
        <button type="button" aria-label="上一位角色" disabled={players.length<2} onClick={()=>switchBy(-1)}><ChevronLeft/></button>
        <b>P{(p.slot ?? pos)+1} · {p.id===myId?'我':p.nick || name}</b>
        <button type="button" aria-label="下一位角色" disabled={players.length<2} onClick={()=>switchBy(1)}><ChevronRight/></button>
      </div>
    </nav>
    <div className="pi-paper" style={{backgroundImage:['tl','tr','bl','br','paper'].map(k=>'url('+art(k)+')').join(',')}}>
      {tab==='属性' ? <>
        <div className="pi-top">
          <div className="pi-identity">
            <div className="pi-profile">
              <div className="pi-portrait">{p.heroId && <img src={skinCard(p.heroId,p.useAdorn) ?? assetUrl('art/heroes/'+p.heroId+'.webp')} alt=""/>}</div>
              <div><small>{hero?.title || '参战角色'}{pve && p.pveLevel ? ' · Lv.'+p.pveLevel : ''}</small><h2>{name}</h2>
                <div className="pi-resources"><Heart/>{p.hp ?? '—'}/{p.maxHp ?? '—'} <Star/>{p.star ?? 0} <Coins/>{p.gold ?? 0}</div>
              </div>
            </div>
            <div className="pi-values">{[['attack','攻击',p.attack ?? p.atk],['defense','防御',p.defense ?? p.def],['hand','手牌',hand.length]].map(([key,title,value])=>
              <span key={key} title={String(title)}><img src={art(String(key))} alt={String(title)}/>{value ?? '—'}</span>)}</div>
          </div>
          <div className="pi-effects">
            {buff ? <><div className="pi-icons">{buffs.map(b=>
              <button type="button" key={b.id} aria-label={buffLabel(b)} aria-pressed={buff===b} onClick={()=>setBuffId(b.id)}>
                <BuffIcon status={b}/></button>)}</div>
              <article aria-live="polite"><strong>{buffLabel(buff)}</strong><p>{buff.desc}</p></article></>
              : <div className="pi-empty">暂无状态效果</div>}
          </div>
        </div>
        <div className="pi-bottom">
          {pve ? <>
            <div className="pi-relics">
              <button type="button" aria-label="上一页筹码" disabled={!page} onClick={()=>setChipIndex((page-1)*10)}><ChevronLeft/></button>
              <div>{Array.from({length:10},(_,i)=>{
                const index = page*10+i, id = relics[index], item = tokens[id];
                const label = item ? item.name+' · '+item.qualityName : id ? '筹码 '+id : '空槽';
                return <button key={index} type="button" disabled={!id} aria-pressed={index===chipIndex && !!id}
                  style={item ? {backgroundImage:'url('+assetUrl('art/market/'+chipTone(item.quality)+'.webp')+')'} : undefined}
                  aria-label={label} title={label} onClick={()=>setChipIndex(index)}>
                  {item?.icon ? <img src={assetUrl('art/market/'+item.icon+'.webp')} alt=""/> : id ? '？' : ''}</button>;
              })}</div>
              <button type="button" aria-label="下一页筹码" disabled={relics.length<=(page+1)*10} onClick={()=>setChipIndex((page+1)*10)}><ChevronRight/></button>
            </div>
            <article><h3>{chip && <em className={'pi-quality '+chipTone(chip.quality)}>{chip.qualityName}</em>}
              {chip?.name || (relics[chipIndex]?'筹码 #'+relics[chipIndex]:'尚未获得筹码')}</h3><p>{plain(chip?.desc)}</p></article>
          </> : <>
            <dl>{metrics.map(([key,text])=><div key={key}><dt>{text}</dt><dd>{p.battleStats?.[key] ?? '—'}</dd></div>)}</dl>
            <article><h3>手牌 <em>{hand.length}</em></h3>
              <div className="pi-hand">{hand.length ? hand.map((c,i)=><span key={i}>{c.name || cardName(c.cardId) || '卡牌'}</span>) : '暂无可见手牌'}</div>
            </article>
          </>}
        </div>
        <footer><span>位置 #{p.nodeId ?? '—'} {monsterCount>0 && ' · 怪物 '+monsterCount}</span>
          {pve && hand.length>0 && <details><summary>手牌 ×{hand.length}</summary>{hand.map(c=>c.name || cardName(c.cardId) || '卡牌').join('、')}</details>}
          {target && <button type="button" onClick={()=>onTarget(target)}>{target.picked?'取消选中':'选择目标'}</button>}
        </footer>
      </> : <div className="pi-skills">
        <div className="pi-skill-title">{name} · {pve?'PVE':'PVP'}</div>
        {list.map((s,i)=>{
          const active = activeId ? s.id===activeId : i===0;
          const cd = p.skillCds?.[String(s.id)] ?? (active?p.skillCd:undefined);
          return <article key={s.id ?? i}><h3><em>{active?'主动':'被动'}</em>{s.name}
            {active && <small>{cd ? '剩 '+cd+' 回合' : s.cooldown ? '冷却 '+s.cooldown+' 回合' : ''}</small>}</h3>
            <p>{plain(s.description || base.find(b=>b.id===s.id)?.description)}</p></article>;
        })}
        {!list.length && <div className="pi-empty">暂无技能信息</div>}
      </div>}
    </div>
  </section>;
}

import { useState } from 'react';
import { Check, RefreshCw, Ticket, CreditCard } from 'lucide-react';
import type { CardCatalogEntry, ChipEntry, GamePlayerSnapshot } from '../shared/api';
import { assetUrl } from '../shared/config';
import tokens from '../shared/chipIcons.json';
import { chipTone } from '../shared/chipQuality';
import '../styles/market.css';

interface Props {
  name: string;
  data: Record<string, unknown>;
  me: GamePlayerSnapshot | null;
  others: GamePlayerSnapshot[];
  cardTable: Record<string, CardCatalogEntry> | null;
  chips: Record<string, ChipEntry> | null;
  busy: boolean;
  onAct: (body: Record<string, unknown>) => void;
}

const icons: Record<string, ChipEntry & {icon: string | null}> = tokens;
const art = (id: string) => assetUrl('art/market/' + id + '.webp');
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const clean = (text?: string) => text?.replace(/\[\/?(?:color|Astral)[^\]]*\]|<[^>]*>/gi, '');
const gold = <img className="mk-coin" src={art('coin')} alt="星币" />;

export function MarketPanel({ name, data, me, others, cardTable, chips, busy, onAct }: Props) {
  const [picked, setPicked] = useState<number[]>([]);
  const relic = name === 'SelectRelicC2S';
  const pve = name === 'PVEShopBuyC2S';
  const ids = list(relic ? data.relics : data.cards).map(Number);
  const discount = pve ? Number(data.disCountGold ?? 0) : 0;
  const prices = ids.map((_, i) => Math.max(0,
    (pve && list(data.talentSkillFreeCard)[i] ? 1 : Number(data.gold)) - discount));
  const total = picked.reduce((sum, i) => sum + prices[i], 0);
  const insufficient = !relic && me?.gold != null && total > me.gold;
  const select = (i: number) => setPicked(prev => relic ? [i] : prev.includes(i)
    ? prev.filter(v => v !== i) : [...prev, i]);
  function submit(skip = false) {
    const slots = skip ? [] : picked;
    if (relic) onAct({ action: 'pveChip', relics: skip ? [] : ids, idx: slots[0] ?? 0, lv: data.lv, supLv: data.supLv });
    else if (pve) onAct(skip ? { action: 'pveShopClose' } : { action: 'pveShopBuy', buyCards: slots });
    else onAct({ action: 'shopBuy', idxs: slots });
  }
  const focus = ids[picked[picked.length - 1]];
  return (
    <div className={'mk ' + (relic ? 'mk-relic' : 'mk-shop')} style={{backgroundImage: 'url("' + art('shop') + '")'}}>
      <h2>{relic ? '请选择一枚战斗筹码' : '卡牌商店'}</h2>
      <div className="mk-info">
        <span>{relic ? '选择一枚筹码，确认后生效' : '点击卡牌加入购买清单，再次点击取消'}</span>
        {relic ? <button type="button" disabled={busy} onClick={() => onAct({ action: 'pveChipReroll' })}>
          <RefreshCw size={16}/> 刷新</button> : <strong>持有 {gold} {me?.gold ?? '—'}</strong>}
      </div>
      <div className="mk-grid">
        {ids.map((id, i) => {
          const selected = picked.includes(i);
          const sold = !relic && Boolean(list(data.alreadys)[i]);
          const chip = chips?.[id] ?? icons[id];
          const icon = icons[id]?.icon;
          const card = cardTable?.[id];
          const title = (relic ? chip?.name : card?.name) || '#' + id;
          const quality = Number(chip?.quality ?? icons[id]?.quality);
          const color = chipTone(quality);
          return <button type="button" key={i} disabled={busy || sold} aria-pressed={selected}
            className={'mk-item ' + (relic ? color : '')} onClick={() => select(i)}>
            {relic ? <>
              <span className="mk-rank">{chip?.qualityName || '战斗筹码'}{chip?.systemName ? ' · ' + chip.systemName : ''}</span>
              <span className="mk-token" style={{ backgroundImage: 'url("' + art(color) + '")' }}>
                {icon ? <img src={art(icon)} alt="" /> : <Ticket size={44}/>}
              </span>
              <b>{title}</b><span className="mk-desc">{clean(chip?.desc)}</span>
            </> : <>
              <span className="mk-cover"><CreditCard/><img src={assetUrl('art/cards/' + id + '.webp')} alt=""
                onError={e => { e.currentTarget.hidden = true; }} />
                {sold ? <img className="mk-badge" src={art('sold')} alt="已售出" />
                  : prices[i] < Number(data.gold) && <img className="mk-sale" src={art('sale')} alt="优惠" />}
              </span>
              <b>{title}</b>
              <span className="mk-price">{sold ? '已售出' : Number.isFinite(prices[i]) ? <>{gold} {prices[i]}</> : '价格待定'}</span>
            </>}
            {selected && <span className="mk-check"><Check strokeWidth={4} size={18}/></span>}
          </button>;
        })}
      </div>
      {!ids.length && <p>{relic ? '暂无候选筹码' : '暂无商品'}</p>}
      {!relic && focus && <div className="mk-detail">{clean(cardTable?.[focus]?.description)}</div>}
      <div className="mk-footer">
        <button type="button" disabled={busy} onClick={() => submit(true)}>{relic ? '不选' : '离开商店'}</button>
        <button type="button" className="mk-confirm" disabled={!picked.length || busy || insufficient}
          style={{ backgroundImage: 'url("' + art('confirm') + '")' }} onClick={() => submit()}>
          {relic ? picked.length ? '确定' : '请选择筹码' : insufficient ? '星币不足' : <>购买 {picked.length} 张 {Number.isFinite(total) && <>{gold} {total}</>}</>}
        </button>
      </div>
      {pve && others.length > 0 && <div className="mk-assist">星币转账
        {others.map(p => <button type="button" disabled={busy} key={p.id} onClick={() => onAct({action:'pveShopTransfer',assistPlayer:p.id})}>
          {p.nick || p.heroName || '#' + p.id}</button>)}
      </div>}
    </div>
  );
}

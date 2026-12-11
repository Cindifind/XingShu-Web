import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ListChecks } from 'lucide-react';

import type {
  CardCatalogEntry,
  ChipEntry,
  GamePlayerSnapshot,
  GameSnapshot,
  PendingAction,
} from '../shared/api';
import { targetUnits } from '../shared/abilities';

/**
 * 待处理协议面板（React 版）。
 *
 * <p>服务端下发需要我回应的 C2S 协议时（选卡 / 商店 / 弃牌 / 追击 / 天赋 …），
 * 这里按协议给出可直接点的按钮，全部走 /api/act（网关自动补 info.sn）。
 *
 * <p>掷骰 / 移动 / 战斗 / 用牌四类不在这里处理：它们已经有专用入口
 * （底部主圆钮、棋盘粉色圈、手牌区），这里只提示一句。
 *
 * <p>兜底：任何协议都能在「原始协议」里改 JSON 后发 /api/send ——
 * values 必须自带 info.sn，默认已经按 pending.sn 填好。
 */

/** 协议 → 中文标题（对齐旧 Vue 版 domain/actionMeta） */
const PROTO_TITLE: Record<string, string> = {
  ThrowDiceC2S: '掷骰',
  ThrowDiceResultC2S: '上报点数',
  MoveC2S: '移动',
  ChoiceDirectionC2S: '选方向',
  StopOrContinueC2S: '继续前进 / 停下',
  MoveAgainC2S: '再走一次',
  UseEffectCardC2S: '用牌 / 放技能',
  UseQuickCardC2S: '快捷牌',
  AbandonCardC2S: '弃牌',
  ShopBuyC2S: '商店购买',
  TriggerDivinationC2S: '占卜',
  LandChoiceTargetC2S: '落点选目标',
  PursuitC2S: '追猎',
  AskBattleC2S: '应战',
  BattleChoiceC2S: '闪避',
  BattleThrowDiceC2S: '战斗掷骰',
  BattleUseCardC2S: '战斗出牌',
  StartGambleC2S: '赌博',
  LotteryChoiceC2S: '抽奖',
  SelectCardC2S: '选卡',
  TriggerEventC2S: '触发事件',
  TriggerDestinyC2S: '触发命运',
  PVEShopBuyC2S: 'PVE 商店',
  SelectRelicC2S: '选筹码',
  PveHeroTalentUpC2S: 'PVE 天赋升级',
  SelectMechanismC2S: '机关选择',
  SelectEventC2S: '事件选择',
  MonsterPursuitC2S: '怪物追击',
  BuyRelicC2S: '购买遗物',
  BuyPlantC2S: '购买建筑卡',
  VendorBuyCardC2S: '商贩购买',
  SelectRewardCardC2S: '选奖励卡',
  SelectPlantCardC2S: '选建筑卡',
  NotifyStoryC2S: '剧情',
};

export interface PendingPanelProps {
  actions: PendingAction[];
  game: GameSnapshot | null;
  me: GamePlayerSnapshot | null;
  cardTable: Record<string, CardCatalogEntry> | null;
  chips: Record<string, ChipEntry> | null;
  busy: boolean;
  onAct: (body: Record<string, unknown>) => void;
  onSendRaw: (proto: string, values: Record<string, unknown>) => void;
  onToast: (msg: string) => void;
}

function cleanDesc(text?: string): string {
  return String(text || '')
    .replace(/\[\/?(?:color|Astral)[^\]]*\]/gi, '')
    .replace(/<img[^>]*>/gi, '');
}

export const PendingPanel: React.FC<PendingPanelProps> = ({
  actions,
  game,
  me,
  cardTable,
  chips,
  busy,
  onAct,
  onSendRaw,
  onToast,
}) => {
  const [idx, setIdx] = useState(0);
  const [open, setOpen] = useState(true);
  const [rawOpen, setRawOpen] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [shopPick, setShopPick] = useState<number[]>([]);
  const [pveShopPick, setPveShopPick] = useState<number[]>([]);
  const [abandonPick, setAbandonPick] = useState<number[]>([]);
  const [talentId, setTalentId] = useState('');

  const sig = useMemo(
    () => actions.map((a) => `${a.name || ''}#${a.sn ?? ''}:${JSON.stringify(a.data || {})}`).join('|'),
    [actions],
  );

  const safeIdx = Math.min(idx, Math.max(0, actions.length - 1));
  const a = actions[safeIdx] || null;
  const name = a?.name || '';
  const d = (a?.data || {}) as Record<string, any>;

  // 换了一批待处理：所有勾选与输入归零，原始协议按新模板重填
  useEffect(() => {
    setIdx(0);
    setShopPick([]);
    setPveShopPick([]);
    setAbandonPick([]);
    setTalentId('');
    setRawOpen(false);
  }, [sig]);

  // 快照每 400ms 会重拉一帧，但 sig 只跟待处理内容有关：
  // 用它当 key 才不会把用户正在改的 JSON 每帧冲掉。
  useEffect(() => {
    const cur = actions[safeIdx];
    if (!cur) return;
    setRawText(JSON.stringify({ info: { sn: Number(cur.sn || 0) }, ...(cur.data || {}) }, null, 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, safeIdx]);

  const cardLabel = (cardId: number): string => {
    const it = cardTable?.[String(cardId)];
    return it?.name ? `${it.name} #${cardId}` : `#${cardId}`;
  };
  const chipLabel = (chipId: number): string => {
    const it = chips?.[String(chipId)];
    if (!it?.name) return `#${chipId}`;
    return `${it.name}${it.qualityName ? `（${it.qualityName}）` : ''} #${chipId}`;
  };
  const chipDesc = (chipId: number): string => cleanDesc(chips?.[String(chipId)]?.desc);

  const toggle = (list: number[], v: number, set: (next: number[]) => void) => {
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  };

  const units = useMemo(
    () =>
      targetUnits(game).map((u) => ({
        ...u,
        hp: (game?.players || []).find((p) => p.id === u.id)?.hp
          ?? (game?.monsters || []).find((m) => m.id === u.id)?.hp,
      })),
    [game],
  );

  const aliveMonsters = (game?.monsters || []).filter((m) => !(m.hp != null && Number(m.hp) <= 0));
  const handCards = me?.cards || [];
  const handLimit = Number(game?.cardInHandLimit || 0);
  const abandonNeed = handLimit > 0 ? Math.max(0, handCards.length - handLimit) : 0;
  const talentUp = (game?.talentUp || {}) as { roleId?: number; talents?: number[]; t?: string };
  const talentUpRoleId = Number(talentUp.roleId || d.roleId || me?.id || game?.myPlayerId || 0);
  const talentList = Array.isArray(talentUp.talents) && talentUp.talents.length
    ? talentUp.talents.map(Number)
    : Array.isArray(d.talents) ? d.talents.map(Number) : [];
  const relics = (Array.isArray(d.relics) ? d.relics : []).map(Number);
  const others = (game?.players || []).filter((p) => !p.isSelf && p.id !== game?.myPlayerId);

  if (!a) return null;

  const body = (() => {
    switch (name) {
      case 'ThrowDiceC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'throwDice' })}>
              掷骰
            </button>
          </div>
        );
      case 'BattleThrowDiceC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'battleDice' })}>
              战斗掷骰
            </button>
          </div>
        );
      case 'GambleThrowDicC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'gambleDice' })}>
              赌博掷骰
            </button>
          </div>
        );
      case 'MoveC2S':
      case 'ChoiceDirectionC2S':
        return (
          <p className="xs-act-hint">
            点棋盘上<b>粉色虚线圈</b>的格子{name === 'ChoiceDirectionC2S' ? '选方向' : '移动'}，这里不用点按钮。
            {d.direction != null ? ` 服务端 direction=${Number(d.direction)}。` : ''}
          </p>
        );
      case 'UseEffectCardC2S':
        return (
          <p className="xs-act-hint">
            {d.notUseSkill ? '本回合禁放技能。' : '在下方手牌区点一张卡 / 技能，棋盘上选目标，再按主圆钮「打出 / 释放」。'}
            结束本窗口按手牌区的「结束用牌」。{d.notMove ? ' 这回合不能移动。' : ''}
          </p>
        );
      case 'AskBattleC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'askBattle', isBattle: true })}>应战</button>
            <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'askBattle', isBattle: false })}>不战</button>
          </div>
        );
      case 'BattleChoiceC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'battleChoice', dodge: true })}>闪避</button>
            <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'battleChoice', dodge: false })}>硬抗</button>
          </div>
        );
      case 'BattleUseCardC2S':
        return (
          <div className="xs-act-row">
            <span className="xs-act-hint">战斗出牌在下方手牌区（攻击方只出攻击牌、防守方只出防御牌）。</span>
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'battleCard', cardUid: 0 })}>出牌完毕</button>
          </div>
        );
      case 'StopOrContinueC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'stopOrContinue', stop: false })}>继续前进</button>
            <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'stopOrContinue', stop: true })}>停下</button>
          </div>
        );
      case 'TriggerDivinationC2S': {
        const ids = (Array.isArray(d.canChoiceIds) ? d.canChoiceIds : []).map(Number);
        return (
          <div className="xs-act-row">
            {ids.length ? ids.map((id) => (
              <button key={id} type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'triggerDivination', id })}>
                占卜 {id}
              </button>
            )) : (
              <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'triggerDivination', id: 0 })}>跳过</button>
            )}
          </div>
        );
      }
      case 'LandChoiceTargetC2S': {
        const ids = Object.keys(d.canTargetIds || {}).map(Number);
        return (
          <div className="xs-act-row">
            {ids.map((id) => {
              const u = units.find((x) => x.id === id);
              return (
                <button key={id} type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'landChoiceTarget', targetIds: [id] })}>
                  选 {u ? `${u.name}${u.monster ? '（怪）' : ''}${u.isSelf ? '（我）' : ''}` : `#${id}`}
                  {u?.hp != null ? ` · HP ${u.hp}` : ''}
                </button>
              );
            })}
            <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'landChoiceTarget', targetIds: [], exit: true })}>
              退出选择
            </button>
          </div>
        );
      }
      case 'PursuitC2S':
        return (
          <div className="xs-act-row">
            {others.map((p) => (
              <button key={p.id} type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'pursuit', selectPlayerId: p.id })}>
                追 {p.nick || p.heroName || `#${p.id}`}
              </button>
            ))}
          </div>
        );
      case 'ShopBuyC2S': {
        const cards = (Array.isArray(d.cards) ? d.cards : []).map(Number);
        return (
          <>
            {cards.length ? (
              <div className="xs-act-picks">
                {cards.map((cid, i) => (
                  <label key={`${cid}-${i}`} className="xs-act-pick">
                    <input
                      type="checkbox"
                      checked={shopPick.includes(cid)}
                      onChange={() => toggle(shopPick, cid, setShopPick)}
                    />
                    {cardLabel(cid)}
                  </label>
                ))}
              </div>
            ) : <p className="xs-act-hint">商店没有可买的卡。</p>}
            <div className="xs-act-row">
              <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'shopBuy', cards: shopPick })}>
                购买选中（{shopPick.length}）
              </button>
              <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'shopBuy', cards: [] })}>不买了</button>
            </div>
          </>
        );
      }
      case 'AbandonCardC2S':
        return (
          <>
            <p className="xs-act-hint">
              手里 {handCards.length} 张
              {handLimit > 0 ? `，本模式手牌上限 ${handLimit} 张 → 弃 ${abandonNeed} 张即可。` : '。服务端不告诉上限：按张数试，成功一次后网关会记住。'}
            </p>
            <div className="xs-act-picks">
              {handCards.map((c) => {
                const uid = Number(c.uniqueId || 0);
                return (
                  <label key={uid} className="xs-act-pick">
                    <input
                      type="checkbox"
                      checked={abandonPick.includes(uid)}
                      onChange={() => toggle(abandonPick, uid, setAbandonPick)}
                    />
                    {c.name || cardLabel(Number(c.cardId || 0))}（uid={uid}）
                  </label>
                );
              })}
            </div>
            <div className="xs-act-row">
              {handLimit > 0 && abandonNeed > 0 ? (
                <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'abandonCard', count: 'auto' })}>
                  弃 {abandonNeed} 张（弃到上限）
                </button>
              ) : null}
              {handCards.map((_, i) => i + 1).map((n) => (
                <button key={n} type="button" className={`xs-btn xs-btn-sm${n === abandonNeed ? ' xs-btn-primary' : ''}`} disabled={busy} onClick={() => onAct({ action: 'abandonCard', count: n })}>
                  弃 {n} 张
                </button>
              ))}
              <button
                type="button"
                className="xs-btn xs-btn-sm"
                disabled={busy || abandonPick.length === 0}
                onClick={() => onAct({ action: 'abandonCard', cardUniqueIds: abandonPick })}
              >
                弃置选中（{abandonPick.length}）
              </button>
            </div>
          </>
        );
      case 'PVEShopBuyC2S': {
        const cards = (Array.isArray(d.cards) ? d.cards : []).map(Number);
        const alreadys = (Array.isArray(d.alreadys) ? d.alreadys : []).map(Boolean);
        return (
          <>
            <p className="xs-act-hint">PVE 商店：你有 {me?.gold ?? 0} 金币。勾选要买的卡（传商店序号），或直接关店。</p>
            <div className="xs-act-picks">
              {cards.map((cid, i) => (
                <label key={`${cid}-${i}`} className="xs-act-pick">
                  <input
                    type="checkbox"
                    disabled={!!alreadys[i]}
                    checked={pveShopPick.includes(i)}
                    onChange={() => toggle(pveShopPick, i, setPveShopPick)}
                  />
                  [{i}] {cardLabel(cid)}{alreadys[i] ? '（已买）' : ''}
                </label>
              ))}
            </div>
            <div className="xs-act-row">
              <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'pveShopBuy', buyCards: pveShopPick })}>
                买下选中（{pveShopPick.length}）
              </button>
              <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'pveShopClose' })}>直接关店</button>
            </div>
            {others.length ? (
              <div className="xs-act-row">
                {others.map((p) => (
                  <button key={p.id} type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'pveShopTransfer', assistPlayer: p.id })}>
                    转账给 {p.nick || p.heroName || `#${p.id}`}
                  </button>
                ))}
              </div>
            ) : null}
          </>
        );
      }
      case 'SelectRelicC2S':
        return (
          <>
            <p className="xs-act-hint">
              选一件筹码（候选 {relics.length} 件，点整块即选，idx 从 0 起）
              {d.lv != null || d.supLv != null ? `，lv=${Number(d.lv || 0)} supLv=${Number(d.supLv || 0)}` : ''}。
            </p>
            <div className="xs-act-picks">
              {relics.map((rid, i) => (
                <button
                  key={`${rid}-${i}`}
                  type="button"
                  className="xs-act-opt"
                  disabled={busy}
                  onClick={() => onAct({ action: 'pveChip', relics, idx: i, lv: d.lv, supLv: d.supLv })}
                >
                  <span className="ot">{i + 1}. {chipLabel(rid)}</span>
                  {chipDesc(rid) ? <span className="od">{chipDesc(rid)}</span> : null}
                </button>
              ))}
              {relics.length === 0 ? <p className="xs-act-hint">服务端没给候选（relics 为空）。</p> : null}
            </div>
            <div className="xs-act-row">
              <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'pveChip', relics: [], idx: 0, lv: d.lv, supLv: d.supLv })}>不选</button>
              <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'pveChipReroll' })}>刷新候选</button>
            </div>
          </>
        );
      case 'PveHeroTalentUpC2S':
        return (
          <>
            <p className="xs-act-hint">
              PVE 升级点：角色 {talentUpRoleId} 要选一个天赋
              {talentUp.t ? `（候选来自 ${talentUp.t}）` : ''}。
            </p>
            <div className="xs-act-picks">
              {talentList.map((tid) => (
                <button
                  key={tid}
                  type="button"
                  className="xs-act-opt"
                  disabled={busy}
                  onClick={() => onAct({ action: 'pveTalentUp', roleId: talentUpRoleId, talentId: tid })}
                >
                  <span className="ot">{chips?.[String(tid)] ? chipLabel(tid) : `天赋 #${tid}`}</span>
                  {chipDesc(tid) ? <span className="od">{chipDesc(tid)}</span> : null}
                </button>
              ))}
              {talentList.length === 0 ? <p className="xs-act-hint">服务端还没推候选天赋，可在下面手填 id。</p> : null}
            </div>
            <div className="xs-act-row">
              <input className="xs-input" style={{ maxWidth: 160 }} placeholder="兜底：talentId" value={talentId} onChange={(e) => setTalentId(e.target.value)} />
              <button
                type="button"
                className="xs-btn xs-btn-sm"
                disabled={busy}
                onClick={() => {
                  const v = Number(talentId) || 0;
                  if (!v) { onToast('先填 talentId'); return; }
                  onAct({ action: 'pveTalentUp', roleId: talentUpRoleId, talentId: v });
                }}
              >
                按 id 升级
              </button>
            </div>
          </>
        );
      case 'SelectMechanismC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'selectMechanism', select: true })}>选择</button>
            <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'selectMechanism', select: false })}>放弃</button>
          </div>
        );
      case 'SelectEventC2S': {
        const events = (Array.isArray(d.events) ? d.events : []).map(Number);
        return (
          <div className="xs-act-row">
            {events.length ? events.map((e, i) => (
              <button key={`${e}-${i}`} type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'selectEvent', events, idx: i })}>
                事件 {e}
              </button>
            )) : (
              <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'selectEvent', events: [], idx: 0 })}>发送空选择</button>
            )}
          </div>
        );
      }
      case 'MonsterPursuitC2S':
        return (
          <>
            <div className="xs-act-row">
              {aliveMonsters.map((m) => (
                <button key={m.id} type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'monsterPursuit', selectId: m.id })}>
                  追击 {m.name || m.heroName || `#${m.id}`}（节点 {m.nodeId ?? '?'}）
                </button>
              ))}
              <button type="button" className={`xs-btn xs-btn-sm${aliveMonsters.length ? '' : ' xs-btn-primary'}`} disabled={busy} onClick={() => onAct({ action: 'monsterPursuit', selectId: 0 })}>
                放弃追击
              </button>
            </div>
            <p className="xs-act-hint">服务端不推候选怪物，按房间里的怪物选；selectId=0 = 不追。</p>
          </>
        );
      case 'BuyRelicC2S': {
        const price = Number(d.relicGold || 0);
        const gold = Number(me?.gold || 0);
        const poor = price > 0 && gold < price;
        return (
          <>
            <p className="xs-act-hint">遗物购买：你有 {gold} 金币。买下 {price ? `${price} 金币` : '（价格未知）'}{d.divinationGold ? `，占卜 ${Number(d.divinationGold)} 金币` : ''}。</p>
            <div className="xs-act-row">
              <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy || poor} onClick={() => onAct({ action: 'buyRelic', select: 2 })}>买下</button>
              <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'buyRelic', select: 0 })}>放弃</button>
            </div>
          </>
        );
      }
      case 'BuyPlantC2S':
      case 'VendorBuyCardC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: name === 'BuyPlantC2S' ? 'buyPlant' : 'vendorBuy', isBuy: true })}>买下</button>
            <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: name === 'BuyPlantC2S' ? 'buyPlant' : 'vendorBuy', isBuy: false })}>不买</button>
          </div>
        );
      case 'SelectRewardCardC2S':
      case 'SelectPlantCardC2S': {
        const ids = (Array.isArray(d.cardIds) ? d.cardIds : []).map(Number);
        return (
          <div className="xs-act-row">
            {ids.map((cid, i) => (
              <button
                key={`${cid}-${i}`}
                type="button"
                className="xs-btn xs-btn-sm xs-btn-primary"
                disabled={busy}
                onClick={() => onAct({ action: name === 'SelectPlantCardC2S' ? 'pveBuildShopCard' : 'pveRoundCard', cardIds: ids, idx: i })}
              >
                选 {cardLabel(cid)}
              </button>
            ))}
          </div>
        );
      }
      case 'SelectCardC2S': {
        const ids = (Array.isArray(d.cardIds) ? d.cardIds : []).map(Number);
        const list = ids.length
          ? ids.map((cid) => ({ id: cid, label: cardLabel(cid) }))
          : handCards.map((c) => ({ id: Number(c.cardId || 0), label: `${cardLabel(Number(c.cardId || 0))} uid=${c.uniqueId ?? 0}` }));
        return (
          <div className="xs-act-row">
            {list.slice(0, 8).map((opt, i) => (
              <button key={`${opt.id}-${i}`} type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'selectCard', cardIds: [opt.id], idx: i })}>
                选 {opt.label}
              </button>
            ))}
            <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'selectCard', cardIds: [] })}>跳过</button>
          </div>
        );
      }
      case 'StartGambleC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'startGamble', isExec: true, guessCode: 0 })}>参与</button>
            <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'startGamble', isExec: false, guessCode: 0 })}>不参与</button>
          </div>
        );
      case 'LotteryChoiceC2S': {
        const n = Number(d.num || 0);
        const options = n ? [n] : [1, 2, 3];
        return (
          <div className="xs-act-row">
            {options.map((x) => (
              <button key={x} type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'lottery', num: x, vals: [] })}>
                抽 {x} 次
              </button>
            ))}
          </div>
        );
      }
      case 'MoveAgainC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'moveAgain' })}>再走一次</button>
          </div>
        );
      case 'TriggerEventC2S':
      case 'TriggerDestinyC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: name === 'TriggerEventC2S' ? 'triggerEvent' : 'triggerDestiny' })}>触发</button>
          </div>
        );
      case 'ThrowDiceResultC2S': {
        const point = Number(game?.lastDice?.point || 0);
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'throwDiceResult', point })}>上报点数 {point}</button>
          </div>
        );
      }
      case 'NotifyStoryC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'pveStory', index: Number(d.index || 0) })}>继续剧情</button>
          </div>
        );
      case 'UseQuickCardC2S':
        return (
          <div className="xs-act-row">
            <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'useQuickCard', cardId: 0 })}>跳过</button>
          </div>
        );
      default:
        return (
          <>
            <p className="xs-act-hint">这个协议没有专用按钮；参数不全时用下面的「原始协议」改 JSON 后发送。</p>
            <div className="xs-act-row">
              <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onSendRaw(name, { info: { sn: Number(a.sn || 0) }, ...(a.data || {}) })}>
                按模板原样发送
              </button>
            </div>
          </>
        );
    }
  })();

  return (
    <section className="xs-card">
      <div className="xs-card-header" style={{ marginBottom: 6 }}>
        <div className="xs-card-title">
          <ListChecks size={16} />
          <span>待处理 · {PROTO_TITLE[name] || name}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {actions.length > 1 ? <span className="xs-badge neutral">{safeIdx + 1} / {actions.length}</span> : null}
          <button type="button" className="xs-btn xs-btn-sm" onClick={() => setOpen((v) => !v)}>
            {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            {open ? '收起' : '展开'}
          </button>
        </div>
      </div>

      {open ? (
        <>
          {actions.length > 1 ? (
            <div className="xs-act-tabs">
              {actions.map((x, i) => (
                <button
                  key={`${x.name}-${i}`}
                  type="button"
                  className={`xs-act-tab${i === safeIdx ? ' on' : ''}`}
                  onClick={() => setIdx(i)}
                >
                  {PROTO_TITLE[x.name || ''] || x.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className="xs-act-body">
            <div className="xs-act-proto">{name}{a.sn != null ? ` · sn=${a.sn}` : ''}{a.isMine === false ? '（别人的待处理）' : ''}</div>
            {body}
          </div>

          <div className="xs-act-raw">
            <button type="button" className="xs-btn xs-btn-sm" onClick={() => setRawOpen((v) => !v)}>
              {rawOpen ? '收起原始协议' : '原始协议（/api/send）'}
            </button>
            {rawOpen ? (
              <>
                <textarea
                  className="xs-act-json"
                  value={rawText}
                  spellCheck={false}
                  onChange={(e) => setRawText(e.target.value)}
                />
                <div className="xs-act-row">
                  <button
                    type="button"
                    className="xs-btn xs-btn-sm xs-btn-primary"
                    disabled={busy}
                    onClick={() => {
                      let values: Record<string, unknown>;
                      try {
                        values = JSON.parse(rawText) as Record<string, unknown>;
                      } catch {
                        onToast('JSON 解析失败');
                        return;
                      }
                      onSendRaw(name, values);
                    }}
                  >
                    发送 {name}
                  </button>
                  <span className="xs-subtext">values 必须自带 info.sn（默认已按 pending.sn 填好）</span>
                </div>
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
};

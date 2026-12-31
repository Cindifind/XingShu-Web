import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Copy, Crown, DoorOpen, Lock, Plus, RefreshCw, Search, Settings, Users, X, Zap } from 'lucide-react';
import { FriendsPanel, inboxCount } from './FriendsPanel';
import { useRoomCreation } from './useRoomCreation';
import { useGameAudio } from './GameAudio';
import { api, type GameLive, type MatchTeam, type GameSnapshot, type LobbyRoomItem, type RoomOptionsResponse } from '../shared/api';
import { loadBoardsCatalog } from '../shared/boardEngine';
import { assetUrl } from '../shared/config';
import scenes from '../shared/sceneLayers.json';
import photos from '../shared/hudPhotos.json';
import '../styles/roomLobby.css';

const capacity = (mode:number) => mode === 12 ? 3 : 4;
const difficulty = ['普通','困难','噩梦','疯狂','极限'];
const pve = (mode:number) => mode === 4 || mode === 12;
const badge = (mode:number) => assetUrl('art/room/'+(pve(mode)?'pve':'pvp')+'.webp');
const colors = ['#ff5966','#a2e858','#54bbff','#ffc344'];
function useMaps() {
  const [maps,set] = useState<Record<string,string[]>>({});
  useEffect(()=>{void loadBoardsCatalog().then(c=>set(c?.mapToScenes ?? {}));},[]);
  return (id:number)=>{
    const key = maps[id]?.find(k=>k in scenes) as keyof typeof scenes | undefined;
    return key ? assetUrl('art/boards/'+scenes[key].file) : assetUrl('art/pick/pattern.webp');
  };
}
function Shell({title,back,children,tools,scene}:{title:string;back:()=>void;children:ReactNode;tools:ReactNode;scene:string}) {
  return <main className="rl" style={{'--scene':'url('+scene+')','--ticket':'url('+assetUrl('art/room/nameplate.webp')+')'} as CSSProperties}>
    <div className="rl-page">
      <header><button className="rl-icon" aria-label="返回" onClick={back}><ArrowLeft/></button>
        <h1>{title}</h1><div className="rl-tools">{tools}</div></header>
      {children}
    </div>
  </main>;
}
function Modal({children,close,label}:{children:ReactNode;close:()=>void;label:string}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close();},[]);
  return <dialog className="rl-dialog" ref={ref} aria-label={label} onCancel={close}>
    <div className="rl-head"><strong>{label}</strong><button className="rl-icon" aria-label="关闭" onClick={close}><X/></button></div>
    {children}
  </dialog>;
}
type Live = {busy:boolean;act:(body:Record<string,unknown>)=>Promise<string>;error:string};
type LobbyProps = {live:GameLive;sessionKey:string;options:RoomOptionsResponse|null;back:()=>void};
export function Settlement({game,act,busy,connected,back}:Pick<Live,'act'|'busy'> & {
  game:GameSnapshot; connected:boolean; back:()=>void;
}) {
  const scene=useMaps();
  const requested=useRef(false);
  const [slow,setSlow]=useState(false);
  const [error,setError]=useState('');
  const {roomId,isMatchRoom,gameFinish}=game;
  const winner=game.players.find(p=>p.id===gameFinish?.winer);
  const target=isMatchRoom?'匹配大厅':'房间 #'+roomId;
  useEffect(()=>{
    if (!connected) { requested.current=false; return; }
    if (requested.current || busy) return;
    requested.current=true;
    void act({action:'returnAfterGame',roomId}).then(setError);
  },[act,busy,connected,roomId]);
  // The first sync can race the server switching RUNNING to WAIT. Retry once
  // after that transition, never poll or loop on repeated SSE snapshots.
  useEffect(()=>{
    if (!connected) return;
    const retry=window.setTimeout(()=>{
      if (!isMatchRoom && requested.current) void act({action:'returnAfterGame',roomId}).then(setError);
    },3000);
    const timer=window.setTimeout(()=>setSlow(true),6000);
    return ()=>{window.clearTimeout(retry);window.clearTimeout(timer);};
  },[act,roomId,isMatchRoom,connected]);
  const syncError=game.lastError?.proto==='SyncRoomC2S' ? game.lastError.msg : '';
  const message=error || syncError;
  return <Shell title="对局结束" scene={scene(game.mapId)} back={back} tools={null}>
    <section className="rl-settlement" role="status">
      <h2>{winner ? '获胜者 · '+(winner.nick || winner.heroName || winner.id) : '本局已结束'}</h2>
      <p>{!connected?'正在等待重新连接…':message || (slow?'仍在等待房间同步':'正在返回'+target+'…')}</p>
      {(slow || message) && connected && <>
        <button disabled={busy} onClick={()=>void act({action:'returnAfterGame',roomId}).then(setError)}>
          <RefreshCw/>重新同步
        </button>
        {!isMatchRoom && <button disabled={busy} onClick={()=>void act({action:'exitRoom',exitType:3,settledRoomId:roomId}).then(setError)}>
          <DoorOpen/>退出房间
        </button>}
      </>}
    </section>
  </Shell>;
}

export function LiveLobby({live,sessionKey,options,back}:LobbyProps) {
  const {createForm,handleSelectMode,creating}=useRoomCreation(live,options);
  const team=live.game?.matchTeam;
  useGameAudio(live.game);
  const error=live.lastError || live.game?.lastError?.msg || '';
  if (team) return <MatchLobby game={live.game} key={team.id} team={team} me={live.snapshot?.accountId} options={options}
    act={live.act} error={error} busy={live.busy} back={back}/>;
  return <RoomBrowser game={live.game} sessionKey={sessionKey} options={options} invite={live.game?.matchInvite}
    busy={live.busy||creating} act={live.act} create={createForm} selectMode={handleSelectMode} back={back} error={error}/>;
}
type BrowserProps = Live & {game?:GameSnapshot|null;sessionKey:string;options:RoomOptionsResponse|null;invite:GameSnapshot['matchInvite'];back:()=>void;create:ReactNode;selectMode:(mode:number)=>void};

export function RoomBrowser({game,options,invite,sessionKey,act,busy,back,create,selectMode,error}:BrowserProps) {
  const modes=options?.modes??[];
  const map = useMaps();
  const [mode,setMode] = useState(4);
  const [social,setSocial]=useState(false);
  const count=inboxCount(game);
  const loaded=useRef(false);
  useEffect(()=>{
    if(busy||loaded.current)return;
    loaded.current=true;
    void act({action:'refreshFriendInbox'});
  },[act,busy]);
  const [rooms,setRooms] = useState<LobbyRoomItem[]>([]);
  const [revision,refresh] = useState(0);
  const [pending,setPending] = useState(true);
  const [page,setPage] = useState(0);
  const [note,setNote] = useState('');
  const [onlyOpen,filter] = useState(false);
  const [dialog,show] = useState<'create'|'search'|'match'|'joinTeam'|LobbyRoomItem>();
  const [code,setCode] = useState('');
  const [password,setPassword] = useState('');
  useEffect(()=>{
    let active=true;
    setPending(true);setNote('');setPage(0);setRooms([]);
    const timer = window.setTimeout(()=>void api.getRooms(sessionKey,mode).then(res=>{
      if (!active) return;
      if (res.ok) setRooms(res.rooms || []);
      else setNote(res.error || '查房失败，请重试');
    }).catch(()=>{if(active)setNote('无法获取房间，请检查连接后刷新');})
      .finally(()=>{if(active)setPending(false);}),100);
    return ()=>{active=false;window.clearTimeout(timer);};
  },[sessionKey,mode,revision]);
  const open=rooms.filter(r=>!r.isPwd && r.playerCount<capacity(r.mode));
  const shown=onlyOpen?open:rooms;
  const pages=Math.max(1,Math.ceil(shown.length/6));
  const join=async(roomId:number,roomServerId?:number,pwd='')=>{
    if(busy || !Number.isSafeInteger(roomId) || roomId<=0) return;
    setNote('正在加入房间…');
    const msg=await act({action:'joinRoom',roomId,roomServerId,password:pwd});
    setNote(msg);
  };
  const close=()=>{show(undefined);setPassword('');setNote('');};
  const feedback=note || error;
  return <Shell title="房间大厅" scene={map(82017)} back={back} tools={<>
    <button className="rl-friends" onClick={()=>setSocial(true)}><Users/>好友{count>0&&<b>{count}</b>}</button>
    <button className="rl-main" disabled={busy||!options} onClick={()=>{setNote('');show('match');}}><Users/>组队匹配</button>
    <button onClick={()=>{setCode('');show('search');}}><Search/>输入房号</button>
    <button disabled={pending} onClick={()=>refresh(n=>n+1)}><RefreshCw/>刷新</button>
  </>}>
    <nav>{modes.map(m=><button key={m.id} aria-pressed={mode===m.id}
      onClick={()=>{if(m.id!==mode){setMode(m.id);setPage(0);setRooms([]);}}}>{m.name}</button>)}</nav>
    {social && <Modal label="好友与邀请" close={()=>setSocial(false)}>
      <FriendsPanel game={game} busy={busy} act={act} error={error}/>
    </Modal>}
    {invite && <button className="rl-light" disabled={busy} onClick={()=>{setCode(invite.id);show('joinTeam');}}>
      {invite.name} 邀请你加入匹配队伍 · 查看邀请</button>}
    <div className="rl-summary"><span role="status">{feedback || (!modes.length && "暂时无法获取模式，请返回后重试") || (pending?'正在查找房间…':'共 '+shown.length+' 个房间')}</span>
      <label><input type="checkbox" checked={onlyOpen} onChange={e=>{filter(e.target.checked);setPage(0);}}/> 仅看可直接加入</label></div>
    <section className="rl-list">
      {shown.slice(page*6,page*6+6).map(r=>{
        const full=r.playerCount>=capacity(r.mode);
        return <button className="rl-row" key={r.roomServerId+'-'+r.roomId} disabled={busy||full}
          onClick={()=>r.isPwd?show(r):void join(r.roomId,r.roomServerId)}>
          <span className="rl-thumb" style={{backgroundImage:'url('+map(r.mapId)+')'}}><img alt={pve(r.mode)?'PVE':'PVP'} src={badge(r.mode)}/></span>
          <span className="rl-name"><strong>{r.roomName||r.mapName||r.modeName} {r.isPwd&&<Lock size={16}/>}</strong>
            <small>#{r.roomId}　{r.roomName?r.mapName:''} {pve(r.mode)?difficulty[r.difficulty]:r.modeName}</small></span>
          <span className="rl-count"><Users/>{r.playerCount}/{capacity(r.mode)}</span>
          <span className="rl-enter">{full?'已满':'加入'}{!full&&<ChevronRight/>}</span>
        </button>;
      })}
      {!shown.length && <div className="rl-empty"><Users/><b>{pending?'查找中…':'暂时没有符合条件的房间'}</b>
        {!pending && <span>换个模式看看，或创建自己的房间</span>}</div>}
    </section>
    <footer>
      <div className="rl-pager"><button aria-label="上一页" disabled={!page} onClick={()=>setPage(page-1)}><ChevronLeft/></button>{page+1} / {pages}
        <button aria-label="下一页" disabled={page+1>=pages} onClick={()=>setPage(page+1)}><ChevronRight/></button></div>
      <button className="rl-light" disabled={!open.length||busy} onClick={()=>{const r=open[Math.floor(Math.random()*open.length)];void join(r.roomId,r.roomServerId);}}><Zap/>快速加入</button>
      <button className="rl-main" disabled={!modes.length||busy} onClick={()=>{setNote('');selectMode(mode);show('create');}}><Plus/>创建房间</button>
    </footer>
    {dialog && <Modal close={close} label={dialog==='match'?'组队匹配':dialog==='joinTeam'?'加入匹配队伍':dialog==='create'?'创建房间':dialog==='search'?'输入房号':'加入房间 #'+dialog.roomId}>
      {feedback&&<p role="status">{feedback}</p>}
      {dialog==='match' && options ? <>
        <MatchSettings options={options} initialMode={mode} busy={busy} submit={body=>act({action:'createMatchTeam',...body}).then(setNote)}/>
        <button className="rl-join-team" disabled={busy} onClick={()=>{setCode(invite?.id||'');show('joinTeam');}}>已有队伍号？加入队伍<ArrowRight/></button>
      </> : dialog==='joinTeam' ? <form onSubmit={e=>{e.preventDefault();void act({action:'joinMatchTeam',teamId:code}).then(setNote);}}>
        <label>匹配队伍号<input autoFocus required inputMode="numeric" pattern="[0-9]{1,19}" value={code} onChange={e=>setCode(e.target.value.trim())}/></label>
        <button className="rl-main" disabled={busy}>加入队伍</button>
      </form> : dialog==='create'||dialog==='match'?create:<form onSubmit={e=>{e.preventDefault();void (dialog==='search'?join(Number(code),undefined,password):join(dialog.roomId,dialog.roomServerId,password));}}>
        {dialog==='search'&&<label>房间号<input required autoFocus inputMode="numeric" pattern="[0-9]+" maxLength={10} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} placeholder="请输入房间号"/></label>}
        <label>房间密码<input type="password" autoFocus={dialog!=='search'} maxLength={12} required={dialog!=='search'} placeholder={dialog==='search'?'公开房间可留空':'请输入密码'} value={password} onChange={e=>setPassword(e.target.value)}/></label>
        <button className="rl-main" disabled={busy || (dialog==='search'&&!Number(code))}>加入房间<ArrowRight/></button>
      </form>}
    </Modal>}
  </Shell>;
}

type WaitProps = Live & {game:GameSnapshot;options?:RoomOptionsResponse|null;back:()=>void};

function SettingsForm({game,options,act,busy,close}:Pick<WaitProps,'game'|'act'|'busy'> & {
  options:RoomOptionsResponse; close:()=>void;
}) {
  const mode=game.mapType||game.mode;
  const spec=options.modes.find(m=>m.id===mode);
  const maps=options.maps.filter(m=>m.mode===mode);
  const [draft,update]=useState(()=>({
    mapId:game.mapId,difficulty:game.difficulty||0,timePlan:game.timePlan||2,
    speedType:game.speedType||2,roomLabel:game.roomLabel||0,skipStory:!!game.skipStory,
    upgradePlan:game.upgradePlan||spec?.defaultUpgrade||1,
  }));
  const current=maps.find(m=>m.id===draft.mapId);
  const [revision]=useState(game.settingsRevision??0);
  const [saving,save]=useState(false);
  const [message,report]=useState('');
  const errorAt=useRef(game.lastError?.t);
  useEffect(()=>{
    if (!saving) return;
    if ((game.settingsRevision??0)!==revision) {close();return;}
    if (game.lastError && game.lastError.t!==errorAt.current) {
      report(game.lastError.msg || '服务器拒绝了本次修改');save(false);return;
    }
  },[saving,revision,game.settingsRevision,game.lastError,close]);
  useEffect(()=>{
    if (!saving) return;
    const timer=setTimeout(()=>{save(false);report('尚未收到确认，请关闭后同步房间');},7000);
    return ()=>clearTimeout(timer);
  },[saving]);
  async function submit() {
    if (busy||saving||!current) return;
    errorAt.current=game.lastError?.t;
    save(true);report('');
    const msg=await act({action:'changeRoom',roomId:game.roomId,settingsRevision:revision,...draft});
    if (msg) {save(false);report(msg);}
  }
  const stale=revision!==(game.settingsRevision??0);
  return <form className="rl-settings" onSubmit={e=>{e.preventDefault();void submit();}}>
    <fieldset disabled={saving||busy||stale}>
      <label>地图<select aria-label="地图" value={draft.mapId} onChange={e=>{
        const id=Number(e.target.value);
        update({...draft,mapId:id,difficulty:0,skipStory:!!maps.find(m=>m.id===id)?.hasStory && draft.skipStory});
      }}>
        {!current && <option value={draft.mapId} disabled>{game.mapName||'请选择地图'}</option>}
        {maps.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select></label>
      {spec?.hasDifficulty && <label>地图难度<select aria-label="地图难度" value={draft.difficulty} onChange={e=>update({...draft,difficulty:Number(e.target.value)})}>
        {difficulty.slice(0,(current?.maxDifficulty??3)+1).map((name,i)=>{
          const locked=i>=2 && i>(game.unlockedDifficulty??0) && !(game.mapId===draft.mapId&&game.difficulty===i);
          return <option key={i} value={i} disabled={locked}>{name}{locked?' · 未解锁':''}</option>;
        })}
      </select></label>}
      {(mode===1||mode===3)&&<label>升星所需星币<select value={draft.upgradePlan} onChange={e=>update({...draft,upgradePlan:Number(e.target.value)})}>
        {['简单 · 15 / 30 / 50','普通 · 20 / 40 / 60','困难 · 20 / 40 / 70'].map((v,i)=><option key={i} value={i+1}>{v}</option>)}
      </select></label>}
      <label>思考时间<select value={draft.timePlan} onChange={e=>update({...draft,timePlan:Number(e.target.value)})}>
        {['短','中','长'].map((v,i)=><option key={i} value={i+1}>{v}</option>)}
      </select></label>
      <label>对局速度<select value={draft.speedType} onChange={e=>update({...draft,speedType:Number(e.target.value)})}>
        <option value={1}>普通</option><option value={2}>快速</option>
      </select></label>
      <label>房间标签<select value={draft.roomLabel} onChange={e=>update({...draft,roomLabel:Number(e.target.value)})}>
        {spec?.labels?.map((label,i)=><option key={i} value={i}>{label}</option>)}
      </select></label>
      {current?.hasStory&&<label>剧情<select value={Number(draft.skipStory)} onChange={e=>update({...draft,skipStory:e.target.value==='1'})}>
        <option value={0}>不跳过</option><option value={1}>跳过</option>
      </select></label>}
    </fieldset>
    {stale||message?<p role="alert">{stale?'设置已更新，请关闭后重新打开':message}</p>:
      spec?.hasDifficulty&&<small>切换地图后默认选择普通难度，确认前可以重新选择。</small>}
    <button className="rl-main" disabled={!current||stale||busy||saving}>{saving?'等待房间确认…':'保存设置'}</button>
  </form>;
}

export function RoomWait({game,options,act,busy,error,back}:WaitProps) {
  const map=useMaps();
  const [social,setSocial]=useState(false);
  const [confirm,ask]=useState<'leave'|'bots'|'settings'>();
  const [note,notify]=useState('');
  const mode=game.mapType||game.mode;
  const players=[...game.players].sort((a,b)=>(a.slot??0)-(b.slot??0));
  const uniqueSlots=players.every(p=>p.slot!=null) && new Set(players.map(p=>p.slot)).size===players.length;
  const base=players.some(p=>p.slot===0)?0:1;
  const indexed=uniqueSlots && players.every(p=>p.slot! >= base && p.slot! < capacity(mode)+base);
  const seats=new Map(players.map((p,i)=>[indexed?p.slot!-base:i,p]));
  const me=players.find(p=>p.id===game.myPlayerId||p.isSelf);
  const host=!!me && me.id===game.masterId;
  const editable=host && game.state===1 && !game.isMatchRoom;
  const missing=Math.max(0,capacity(mode)-players.length);
  const waiting=players.filter(p=>p.id!==game.masterId&&!p.ready&&!p.isBot);
  const blocked=mode===7 && missing>0 && players.length>1;
  const canStart=host && !waiting.length && !blocked;
  const hint=blocked?'此模式需要全员到齐':waiting.length?'等待 '+waiting.length+' 位玩家准备':host?'队员已就绪':'等待房主开始';
  const canvas=map(game.mapId);
  const upgrade=({1:'15/30/50',2:'20/40/60',3:'20/40/70'} as Record<number,string>)[game.upgradePlan];
  const settings = [game.modeName,pve(mode)&&difficulty[game.difficulty],game.speedType===2?'快速':'普通速度',
    game.timePlan&&'思考时间 · '+['','短','中','长'][game.timePlan],
    (mode===1||mode===3)&&upgrade&&'升星 · '+upgrade,
    game.roomLabel&&options?.modes.find(m=>m.id===mode)?.labels[game.roomLabel],game.skipStory&&'跳过剧情'];
  const send=async(body:Record<string,unknown>)=>{
    ask(undefined);notify('');
    const msg=await act(body);
    if(msg) notify(msg);
  };
  useEffect(()=>{if(confirm==='bots'&&(!canStart||!missing))ask(undefined);},[confirm,canStart,missing]);
  useEffect(()=>{if(note){const timer=setTimeout(()=>notify(''),3500);return ()=>clearTimeout(timer);}},[note]);
  const copy=async()=>{
    try{await navigator.clipboard.writeText(String(game.roomId));notify('已复制房间号');}
    catch{notify('请手动复制房间号 '+game.roomId);}
  };
  return <Shell title="等待大厅" scene={canvas} back={back} tools={<>
    {editable&&<button onClick={()=>ask('settings')} disabled={busy||!options}><Settings/>房间设置</button>}
    <button onClick={copy} title="复制房间号">{game.isPwd&&<Lock/>}房间号 {game.roomId}<Copy/></button>
    <button className="rl-icon" aria-label="同步房间" disabled={busy} onClick={()=>send({action:'syncRoom'})}><RefreshCw/></button>
  </>}>
    <div className="rl-wait">
      <article className="rl-map">
        <div style={{backgroundImage:'url('+canvas+')'}}><img alt={pve(mode)?'PVE':'PVP'} src={badge(mode)}/>
          <strong>{game.mapName||'等待地图信息'}</strong></div>
        <h2>{game.roomName || game.modeName}</h2>
        <div className="rl-tags">{settings.filter(Boolean).map(t=><span key={String(t)}>{t}</span>)}</div>
      </article>
      <section className="rl-slots">
        <div><h2>房间成员</h2><b><Users/>{players.length} / {capacity(mode)}</b></div>
        {Array.from({length:Math.max(players.length,capacity(mode))},(_,i)=>{
          const p=seats.get(i);
          const master=!!p && p.id===game.masterId;
          const photo=p && photos[String(p.standingPainting||p.useAdorn||p.heroId) as keyof typeof photos];
          return p ? <div className="rl-player" key={p.id} style={{'--color':colors[i%4]} as CSSProperties}>
            <span>{photo?<img alt="" src={assetUrl('art/hud/'+photo+'.webp')}/>:<>P{i+1}</>}</span>
            <strong>{p.nick || '玩家 '+(i+1)}{p===me&&<small>我</small>}</strong>
            <b className={master?'master':p.ready||p.isBot?'ready':''}>{master?<><Crown/>房主</>:p.isBot?'人机':p.ready?<><Check/>已准备</>:'未准备'}</b>
          </div> : <button className="rl-vacant" disabled={busy||game.isMatchRoom||game.state!==1}
            onClick={()=>setSocial(true)} key={'empty'+i}><Plus/>{game.isMatchRoom?'等待匹配':'邀请好友'}</button>;
        })}
      </section>
    </div>
    <footer>
      <button onClick={()=>ask('leave')} disabled={busy}><DoorOpen/>退出房间</button>
      <div className="rl-status" role="status">{note || error || hint}</div>
      {host?<button className="rl-main" disabled={busy||!canStart} onClick={()=>missing?ask('bots'):send({action:'start',isAddBot:false})}>开始游戏<ArrowRight/></button>:
        <button className="rl-main" disabled={busy||!me||!game.masterId} onClick={()=>send({action:'ready',isReady:!me?.ready})}>{me?.ready?'取消准备':'准备'}<Check/></button>}
    </footer>
    {social && <Modal label="邀请好友进房" close={()=>setSocial(false)}>
      <FriendsPanel game={game} busy={busy} act={act} error={error}/>
    </Modal>}
    {confirm==='settings' && editable && options && <Modal label="房间设置" close={()=>ask(undefined)}>
      <SettingsForm game={game} options={options} act={act} busy={busy} close={()=>ask(undefined)}/>
    </Modal>}
    {confirm && confirm!=='settings' && <Modal label={confirm==='leave'?'退出房间':'人数不足'} close={()=>ask(undefined)}>
      <p>{confirm==='leave'?'确定退出当前房间吗？':'还有 '+missing+' 个空位，是否补入 '+missing+' 名人机并开始游戏？'}</p>
      <footer><button onClick={()=>ask(undefined)}>取消</button>
      <button className="rl-main" disabled={busy||(confirm==='bots'&&!canStart)}
        onClick={()=>send(confirm==='leave'?{action:'exitRoom',exitType:3}:{action:'start',isAddBot:true})}>{confirm==='leave'?'确定退出':'补齐并开始'}</button></footer>
    </Modal>}
  </Shell>;
}

type MatchChoice = {mode:number;mapId:number;difficulty:number};
function MatchSettings({options,initialMode,team,busy,submit}:{
  options:RoomOptionsResponse;initialMode:number;team?:MatchTeam;busy:boolean;submit:(choice:MatchChoice)=>Promise<void>;
}) {
  const first=(mode:number)=>options.maps.find(m=>m.mode===mode)?.id??0;
  const [mode,setMode]=useState(initialMode);
  const [mapId,setMap]=useState(()=>team?.mapId??first(initialMode));
  const [level,setLevel]=useState(team?.difficulty??0);
  const maps=options.maps.filter(m=>m.mode===mode);
  const selected=maps.find(m=>m.id===mapId);
  const random=mode!==7&&mode!==11;
  return <form className="rl-settings" onSubmit={e=>{e.preventDefault();void submit({mode,mapId,difficulty:level});}}>
    <fieldset disabled={busy}>
      <label>模式<select value={mode} onChange={e=>{
        const next=Number(e.target.value);setMode(next);setMap(first(next));setLevel(0);
      }}>{options.modes.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label>地图<select value={mapId} onChange={e=>{setMap(Number(e.target.value));setLevel(0);}}>
        {maps.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
        {random&&<option value={0}>随机地图</option>}
      </select></label>
      {pve(mode)&&<label>难度<select value={level} onChange={e=>setLevel(Number(e.target.value))}>
        {difficulty.slice(0,(selected?.maxDifficulty??3)+1).map((d,i)=><option key={d} value={i}>{d}</option>)}
      </select></label>}
    </fieldset>
    {!team&&<small>可单人匹配，也可先邀请队友。建队后由队长开始匹配。</small>}
    <button className="rl-main" disabled={busy||(!selected&&(!random||mapId!==0))}>{team?'保存匹配设置':'创建匹配队伍'}</button>
  </form>;
}

function MatchLobby({game,team,me,options,busy,error,act,back}:Live & {
  game?:GameSnapshot|null;team:MatchTeam;me?:number;options:RoomOptionsResponse|null;back:()=>void;
}) {
  const map=useMaps();
  const [dialog,show]=useState<'settings'|'invite'|'exit'>();
  const [note,setNote]=useState('');
  const [seconds,tick]=useState(0);
  const matching=team.state===2;
  const waiting=team.state===1;
  const leader=!!me&&team.leaderId===me;
  const players=team.players??[];
  const self=players.find(p=>p.id===me);
  const canStart=!!self&&players.every(p=>p.id===me||p.ready);
  const canvas=map(team.mapId||82017);
  const mode=options?.modes.find(m=>m.id===team.mode)?.name;
  const name=team.mapId===0?'随机地图':options?.maps.find(m=>m.id===team.mapId)?.name||'同步队伍中';
  useEffect(()=>{
    if(!matching){tick(0);return;}
    const start=Date.now();
    const timer=setInterval(()=>tick(Math.floor((Date.now()-start)/1000)),1000);
    return ()=>clearInterval(timer);
  },[matching]);
  useEffect(()=>{show(undefined);},[team.state,leader]);
  useEffect(()=>{if(!note)return;const id=setTimeout(()=>setNote(''),3500);return ()=>clearTimeout(id);},[note]);
  async function send(action:string,extra:Record<string,unknown>={}){
    if(busy)return;
    setNote('');
    const msg=await act({action,teamId:team.id,...extra});
    if(msg){setNote(msg);return;}
    show(undefined);
  }
  async function copy(){
    try {await navigator.clipboard.writeText(team.id);setNote('队伍号已复制');}
    catch {setNote('队伍号 '+team.id);}
  }
  const status=matching?'正在匹配 · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+
    (team.estimatedWaitTime?' · 预计 '+team.estimatedWaitTime+' 秒':''):
    !waiting?'正在同步对局…':leader?(canStart?'可直接开始匹配，系统将补齐队友':'等待队员准备'):self?.ready?'等待队长开始匹配':'准备后由队长开始匹配';
  return <Shell title="匹配队伍" scene={canvas} back={back} tools={<>
    {leader&&waiting&&<button disabled={busy||!options} onClick={()=>show('settings')}><Settings/>匹配设置</button>}
    <button className="rl-team-id" onClick={copy}>队伍号 {team.id}<Copy/></button>
    <button className="rl-icon" aria-label="同步队伍" disabled={busy} onClick={()=>send('refreshMatchTeam')}><RefreshCw/></button>
  </>}>
    <div className="rl-wait">
      <article className="rl-map">
        <div style={{backgroundImage:'url('+canvas+')'}}><img alt={pve(team.mode)?'PVE':'PVP'} src={badge(team.mode)}/><strong>{name}</strong></div>
        <h2>{mode}</h2>
        <div className="rl-tags"><span>{matching?'匹配中':waiting?'等待准备':'同步中'}</span>
          {pve(team.mode)&&<span>{difficulty[team.difficulty]}</span>}</div>
      </article>
      <section className="rl-slots">
        <div><h2>队伍成员</h2><b><Users/>{players.length} / {capacity(team.mode)}</b></div>
        {players.map((p,i)=><div className="rl-player" key={p.id} style={{'--color':colors[i%4]} as CSSProperties}>
          <span>P{i+1}</span><strong>{p.nick||p.id}{p.id===me&&<small>我</small>}</strong>
          <b className={p.id===team.leaderId?'master':p.ready?'ready':''}>{p.id===team.leaderId?<><Crown/>队长</>:p.ready?<><Check/>已准备</>:'未准备'}</b>
        </div>)}
        {Array.from({length:Math.max(0,capacity(team.mode)-players.length)},(_,i)=>
          <button className="rl-vacant" key={i} disabled={!waiting||busy} onClick={()=>leader?show('invite'):copy()}>
            {waiting?<><Plus/>{leader?'邀请队友':'复制队伍号'}</>:'等待匹配'}</button>)}
      </section>
    </div>
    <footer>
      <button disabled={busy||(!waiting&&!matching)} onClick={()=>show('exit')}><DoorOpen/>退出队伍</button>
      <div role="status" className="rl-status">{note||error||status}</div>
      {leader?<button className="rl-main" disabled={busy||(!matching&&(!waiting||!canStart))}
        onClick={()=>send(matching?'cancelMatch':'startMatch')}><Zap/>{matching?'取消匹配':'开始匹配'}</button>:
        <button className="rl-main" disabled={busy||!waiting||!self} onClick={()=>send('matchTeamReady',{isReady:!self?.ready})}>
          <Check/>{self?.ready?'取消准备':'准备'}</button>}
    </footer>
    {dialog&&<Modal label={dialog==='settings'?'匹配设置':dialog==='invite'?'邀请队友':'退出队伍'} close={()=>show(undefined)}>
      {dialog!=='invite'&&(note||error)&&<p role="alert">{note||error}</p>}
      {dialog==='settings'&&options&&<MatchSettings options={options} initialMode={team.mode} team={team} busy={busy} submit={b=>send('changeMatchTeam',b)}/>}
      {dialog==='invite'&&<>
        <FriendsPanel game={game} busy={busy} act={act} error={error}/>
        <footer><button type="button" onClick={copy}><Copy/>复制队伍号</button></footer>
      </>}
      {dialog==='exit'&&<><p>{matching?'正在匹配中，退出会影响队友的排队。确定退出？':'确定退出当前匹配队伍？'}</p><footer><button onClick={()=>show(undefined)}>取消</button>
        <button className="rl-main" disabled={busy} onClick={()=>send('exitMatchTeam')}>确定退出</button></footer></>}
    </Modal>}
  </Shell>;
}

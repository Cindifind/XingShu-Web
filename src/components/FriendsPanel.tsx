import {useEffect,useRef,useState} from 'react';
import {Check,DoorOpen,RefreshCw,Send,UserPlus,Users} from 'lucide-react';
import type {FriendEntry,GameLive,GameSnapshot} from '../shared/api';

type Props={game?:GameSnapshot|null;act:GameLive['act'];busy:boolean;error:string};
export function inboxCount(game?:GameSnapshot|null){
  return (game?.roomInvites?.filter(i=>i.valid).length??0)+(game?.friendRequests?.length??0)+(game?.matchInvite?1:0);
}

export function FriendsPanel({game,act,busy,error}:Props){
  const team=game?.matchTeam;
  const room=game?.roomId;
  const inviting=!!(room||team);
  const [tab,select]=useState<'friends'|'inbox'|'uid'>(!inviting&&inboxCount(game)?'inbox':'friends');
  const [uid,setUid]=useState('');
  const [query,search]=useState('');
  const [note,setNote]=useState('');
  const requested=useRef('');
  const command=tab==='inbox'?'refreshFriendInbox':'refreshFriends';
  useEffect(()=>{
    if(busy||tab==='uid'||requested.current===command)return;
    requested.current=command;
    void act({action:command}).then(setNote);
  },[command,tab,busy,act]);

  const friends=(game?.friends??[]).filter(p=>[p.name,p.note,p.playerId].some(s=>s?.toLowerCase().includes(query.trim().toLowerCase())))
    .sort((a,b)=>Number(!!b.isOnline)-Number(!!a.isOnline));
  const members=new Set((team?.players??game?.players??[]).map(p=>String(p.id)));
  const invite=team?'inviteMatchTeam':'inviteFriend';
  const latest=game?.lastError;
  const failure=latest?.proto && /Friend|JoinRoom|MatchTeam/.test(latest.proto)
    ? latest.msg||'服务器拒绝了操作，错误码 '+latest.err:'';
  async function send(action:string,playerId?:string,roomId?:string){
    if(busy)return;
    setNote('');
    const err=await act({action,playerId,
      roomId:action==='inviteFriend'?room:roomId,
      teamId:action==='joinMatchTeam'?game?.matchInvite?.id:team?.id});
    if(err){setNote(err);return}
    setUid('');
    setNote(action==='addFriend'?'已提交好友申请':action==='acceptFriend'?'已提交同意请求':
      action===invite?'已提交邀请请求':'正在加入…');
  }
  function person(p:FriendEntry){
    return <div className="friend-name"><b>{p.note||p.name||'玩家'}</b>
      <small>{p.note&&p.name?p.name+' · ':''}UID {p.playerId}</small></div>;
  }
  const count=inboxCount(game);
  const invites=[...(game?.roomInvites??[])].sort((a,b)=>(b.time??0)-(a.time??0));
  return <section className="friend-panel">
    <nav>
      <button aria-pressed={tab==='friends'} onClick={()=>select('friends')}>好友</button>
      {!inviting&&<button aria-pressed={tab==='inbox'} onClick={()=>select('inbox')}>邀请与申请 {count||''}</button>}
      <button aria-pressed={tab==='uid'} onClick={()=>select('uid')}>{inviting?'UID 邀请':'添加好友'}</button>
    </nav>
    {tab!=='uid'&&<div className="friend-actions">
      {tab==='friends'?<input type="search" placeholder="搜索昵称、备注或 UID" aria-label="搜索好友" value={query} onChange={e=>search(e.target.value)}/>:
        <strong>收到的邀请和好友申请</strong>}
      <button aria-label="刷新列表" disabled={busy} onClick={()=>void act({action:command}).then(setNote)}><RefreshCw/></button>
    </div>}
    {tab==='friends'&&<div className="friend-list">
      {friends.map(p=><div key={p.playerId}>
        {person(p)}
        <small className={p.isOnline?'friend-online':''}>{!p.isOnline?'离线':p.isBusy?'忙碌':'在线'}</small>
        {inviting&&<button className="rl-light" disabled={busy||members.has(p.playerId)||!p.isOnline}
          onClick={()=>send(invite,p.playerId)}><Send/>{members.has(p.playerId)?'已加入':'邀请'}</button>}
      </div>)}
      {!friends.length&&<p>{busy?'正在获取好友…':query?'没有匹配的好友':'好友列表为空'}</p>}
    </div>}
    {tab==='inbox'&&<div className="friend-list">
      {game?.matchInvite&&<div><Users/><div className="friend-name"><b>{game.matchInvite.name}</b><small>匹配队伍 {game.matchInvite.id}</small></div>
        <button className="rl-main" disabled={busy} onClick={()=>send('joinMatchTeam')}>加入队伍</button></div>}
      {invites.map(p=><div key={p.playerId}>
        <div className="friend-name"><b>{p.name||p.playerId} 邀请你加入房间</b>
          <small>{p.roomName} #{p.roomId}{p.playerCount?' · '+p.playerCount+' 人':''}</small></div>
        <button className="rl-main" disabled={busy||!p.valid} onClick={()=>send('acceptRoomInvite',p.playerId,p.roomId)}>
          <DoorOpen/>{p.valid?'接受邀请':'已失效'}</button></div>)}
      {game?.friendRequests?.map(p=><div key={p.playerId}><UserPlus/>{person(p)}
        <button className="rl-light" disabled={busy} onClick={()=>send('acceptFriend',p.playerId)}><Check/>同意申请</button></div>)}
      {!count&&!game?.roomInvites?.length&&<p>{busy?'正在获取邀请…':'暂无邀请或好友申请'}</p>}
    </div>}
    {tab==='uid'&&<form onSubmit={e=>{e.preventDefault();void send(inviting?invite:'addFriend',uid)}}>
      <label>玩家 UID<input autoFocus required inputMode="numeric" pattern="[1-9][0-9]{0,18}" value={uid} onChange={e=>setUid(e.target.value.trim())}/></label>
      <button className="rl-main" disabled={busy}><Send/>{inviting?'发送邀请':'发送好友申请'}</button>
    </form>}
    {(failure||error||note)&&<p role="status">{failure||error||note}</p>}
  </section>;
}

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
import {readFileSync} from 'node:fs'
const bundle=buildSync({entryPoints:['src/shared/abilities.ts'],bundle:true,write:false,format:'esm'})
const {pursuitTargets,unitCandidates,abilityCheck,abilityOfSkill}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const catalog=JSON.parse(readFileSync('xingshu/ability_conditions.json','utf8'))
const unit=(id,nodeId,extra={})=>({id,nodeId,hp:8,teamId:2,...extra})
const game={
  players:[unit(1,0,{teamId:1,isSelf:true}),unit(2,6),unit(3,7),unit(4,8,{teamId:1}),unit(5,9,{buffs:{a:{buffId:1030101}}})],
  monsters:[unit(11,1),unit(12,2,{hp:0}),unit(13,3,{notSelect:true}),unit(14,4),unit(15,5,{teamId:1})],
  mapGraph:Object.fromEntries(Array.from({length:10},(_,i)=>[i,[i+1]])),
  lands:[{nodeId:4,landType:13}]
}
const ids=rows=>rows.map(p=>p.id)
test('突击门排除队友、死亡、不可选及医院目标',()=>{
  assert.deepEqual(ids(pursuitTargets(game,1,true)),[11])
  assert.deepEqual(ids(pursuitTargets(game,1,false)),[2,3,5])
})
test('南希露 PVE 普通和潜能技能均只选一只合法怪物，状态变化后不允许确认',()=>{
  for(const id of [12002,12003]){
    const skill=abilityOfSkill(catalog,id)
    assert.deepEqual(ids(unitCandidates(skill,game,true,1)),[11])
    const pick={targets:[11],targetNodes:[]}
    assert.ok(abilityCheck(skill,game,true,1,pick).ok)
    assert.equal(abilityCheck(skill,{...game,monsters:[unit(11,1,{notSelect:true})]},true,1,pick).ok,false)
  }
})
test('南希露 PVP 排除六格内、队友和带 1030101 的角色',()=>{
  const skill=abilityOfSkill(catalog,12001)
  assert.deepEqual(ids(unitCandidates(skill,game,false,1)),[3])
  assert.equal(abilityCheck(skill,game,false,1,{targets:[2],targetNodes:[]}).ok,false)
})

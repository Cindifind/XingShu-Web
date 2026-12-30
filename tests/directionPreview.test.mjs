import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'

const bundle=buildSync({entryPoints:['src/shared/directionPreview.ts'],bundle:true,write:false,format:'esm'})
const {directionPreview}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const game={mode:1,upgradePlan:1,mapGraph:{0:[1,2],1:[0,3],2:[0,4],3:[1,5],4:[2,5],5:[3,4,6]}}
const me={slot:0,lv:0,gold:15}
const nodes=[{id:1,type:1,spawn:1},{id:4,type:2}]
function route(steps,player={},room={},suggest=true){
  return directionPreview({...game,...room},nodes,{...me,...player},0,[1,2],steps,suggest)
}

test('Only the exact landing qualifies on another player’s base',()=>{
  assert.deepEqual([...route(1).recommended],[1])
  assert.deepEqual([...route(2).recommended],[2])
  assert.deepEqual([...route(3).recommended],[2])
  assert.deepEqual([...route(3,{beBornNodeId:1}).recommended],[1,2])
  assert.deepEqual([...route(3,{slot:1,beBornNodeId:0}).recommended],[2])
})
test('Room plan, mode, level, coins and road suggestion preference gate recommendations',()=>{
  assert.equal(route(1,{gold:14}).recommended.size,0)
  assert.equal(route(1,{lv:3,gold:999}).recommended.size,0)
  assert.equal(route(1,{}, {mode:7}).recommended.size,0)
  assert.equal(route(1,{}, {upgradePlan:2}).recommended.size,0)
  assert.equal(route(1,{lv:1,gold:20},{upgradePlan:5}).recommended.size,1)
  assert.equal(route(1,{}, {},false).recommended.size,0)
})
test('Merged paths retain their first choices and legal terminals without an immediate reversal',()=>{
  const p=route(4)
  assert.deepEqual(p.ends,new Set([3,4,6]))
  assert.deepEqual(p.edges.find(e=>e.to===6).roots,new Set([1,2]))
  assert.deepEqual(p.edges.find(e=>e.from===0 && e.to===1).ends,new Set([4,6]))
  assert.equal(route(0).edges.length,0)
  assert.deepEqual(route(2).ends,new Set([3,4]))
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
const bundle=buildSync({entryPoints:['src/shared/settlement.ts'],bundle:true,write:false,format:'esm'})
const {isSettled}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

test('finish notification or settlement state unmounts the live board',()=>{
  assert.equal(isSettled({roomId:12,state:25,gameFinish:{roomId:12,winer:0}}),true)
  assert.equal(isSettled({roomId:12,state:25,gameFinish:{winer:1}}),true)
  assert.equal(isSettled({roomId:12,state:30}),true)
  assert.equal(isSettled({roomId:12,state:25}),false)
  assert.equal(isSettled({roomId:12,state:25,gameFinish:{roomId:15}}),false)
  for (const state of [0,1,10,15,20]) assert.equal(isSettled({roomId:12,state,gameFinish:{roomId:12}}),false)
})

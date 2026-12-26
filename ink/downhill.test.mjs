import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as file} from 'node:fs'
import {start} from './agent.mjs'
import {scoutTurn} from './scout.mjs'
import {temporary} from './controls.mjs'
import {won} from './world.mjs'

test('Descend a steep curved platform before the last takeoff',async()=>{
 const png=file(new URL('./proof/downhill.png',import.meta.url))
 await temporary(async api=>{
   const g=await start(png,api)
   while(g.stage==='thinking')await scoutTurn(g,api)
   assert.equal(g.stage,'solved')
   assert(won(g.map,g.state))
   assert.equal(g.rec.version,1)
   assert.equal(g.steps.filter(s=>s.action==='jump'&&s.accepted).length,2)
 })
})

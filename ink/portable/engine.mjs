import {start} from '../agent.mjs'
import {snapshot as display} from '../snapshot.mjs'
import {scoutTurn, SCOUT_MODEL} from '../scout.mjs'
import {applyLine,suggestRepair} from '../repair.mjs'
import {W} from '../../src/vision.ts'

// The UI embeds the two immutable photos. Each revision references a photo
// slot, without copying files, opening an account or writing to disk.
const practice = {
  create(original) {
    return {version:1, history:[original]}
  },
  extract(rec, cutout) {
    if (![1,3].includes(rec.version) || rec.history.at(-1)===cutout) {
      throw Error('There is no pencil in this revision.')
    }
    rec.version=rec.history.push(cutout)
    return rec
  },
  inspect(rec) {
    const original=rec.history[0]
    return {
      available:rec.version===2 && rec.history.at(-1)!==original,
      restored:rec.version===3 && rec.history.at(-1)===original
    }
  },
  restore() {
    throw Error('Pip needs permission to restore the pencil.')
  }
}

function restore(rec) {
  if (!practice.inspect(rec).available) throw Error('No original is available to restore.')
  rec.version=rec.history.push(rec.history[0])
  return rec
}

export function createEngine() {
  let active,run=0
  async function dispatch(url, data) {
    if (url==='/mode') return {storage:'Practice',model:SCOUT_MODEL,studio:true}
    if (url==='/session') return null
    const {game,pixels,suggestion,edit}=active||{}
    if (url==='/preview' || url==='/start') {
      // Preview runs the real scanner and spawn checks on a separate draft.
      const next=await start(data,practice,{kit:data.kit===true})
      if (url==='/preview') {
        const {w,h,start,goal}=next.map
        const valid=next.stage!=='invalid'
        return {w,h,start,goal,valid,reason:valid?'':next.reason}
      }
      active={game:next,pixels:{data:data.data,h:data.h}}
      run++
    } else if (url==='/turn') {
      if (!game) throw Error('Start a drawing first.')
      const {turn,approval}=data
      const current=data.run===undefined || data.run===run
      if (current && game.steps.length===turn && ['thinking','waiting'].includes(game.stage)) {
        const waiting=game.stage==='waiting'
        if (waiting ? !['yes','no'].includes(approval) : approval!==null) {
          throw Error('The answer does not match this turn.')
        }
        const api=waiting && approval==='yes' ? {...practice,restore} : practice
        await scoutTurn(game,api,{approval})
        if (active.game===game && game.stage==='stuck' && !game.declined && !edit) {
          active.suggestion=await suggestRepair(game,pixels)
        }
      }
    } else if (url==='/repair') {
      if (!game) throw Error('Start a drawing first.')
      // Only accept the proposal cached for this exact drawing and turn.
      // A new game starts with its own inventory and restore permissions.
      if (data?.run===run && data.turn===game.steps.length && game.stage==='stuck' &&
          !game.declined && !edit && suggestion) {
        const input={data:applyLine(pixels,suggestion),h:pixels.h,image:game.map.image}
        const next=await start(input,practice,{kit:game.kit})
        if (active.game===game) {
          active={game:next,edit:{...suggestion}}
          run++
        }
      }
    } else {
      throw Error('Unknown practice action.')
    }
    const result={...display(active.game),run}
    if ('suggestion' in active) result.suggestion=active.suggestion
    if (active.edit) result.edit=active.edit
    return result
  }
  return {width:W,dispatch}
}

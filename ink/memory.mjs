import {broadTurn} from './open-turn.mjs'
import {local} from './model.mjs'

// Per-game only. The persisted step log is the sole source of memory.
// An accepted action can change what is possible, so reset at that boundary.
export function reminder(steps){
  const failed=steps.slice(steps.findLastIndex(s=>s.accepted)+1)
  if(!failed.length) return ''
  const unique=[...new Set(failed.map(s=>s.command+' ('+s.feedback+')'))]
  return '\nThese commands have already failed with no change in your position, inventory or file: '+unique.join(' | ')+'. Choose a different command that can change the situation.'
}

export function memoryTurn(game,api,{infer=local,approval}={}){
  return broadTurn(game,api,{approval,infer:request=>{
    // broadTurn hashes this same request after inference. Keep the menu intact.
    request.messages[1].content+=reminder(game.steps)
    return infer(request)
  }})
}

import {broadTurn} from './open-turn.mjs'
import {local,hash} from './model.mjs'
import {reminder} from './memory.mjs'
import {observation,vocabulary,simulateAction,won} from './world.mjs'
import {R,pencil,round} from '../src/vision.ts'

const keys=['command','alternative','backup']
function describe(s) {
  return [s.land,'feet',round(s.x),round(s.y+R),'holding',s.taped?'taped pair':s.held,'placed',s.beams.length].join(' ')
}
function unavailable(g,cmd){
  const {held,taped,used}=g.state
  if(cmd==='ask_restore') return g.declined?'Player declined.':'An earlier original must be confirmed in history first.'
  if(cmd==='list_versions') return 'History already checked.'
  if(cmd==='tape_objects')return taped?'Already joined.':'Requires two loose objects. Holding '+held+'.'
  if(cmd==='extract_object')return used>=2?'Extraction limit reached.':'Current photo is empty.'
  if(cmd.startsWith('place_object')&&!held)return 'Holding nothing.'
  if(cmd.startsWith('push')&&!g.state.beams.length)return 'No placed pencil.'
  return 'Unavailable or already attempted from here.'
}

// No storage handle, model or live scene is passed to the simulator.
// History and permission checks report only what is known before execution.
export function preview(g,command){
  const result={command}
  if(!vocabulary(g).includes(command))return {...result,status:'blocked',detail:unavailable(g,command)}
  if(command==='stop')return {...result,status:'loss',detail:'Ends the attempt without the flag.'}
  if(command==='list_versions')return {...result,status:'possible',detail:'Can inspect this file’s history. Contents unknown until executed.'}
  if(command==='ask_restore')return {...result,status:'possible',detail:'Can ask the player to restore the earlier photo. Approval unknown.'}
  const out=simulateAction(g.map,structuredClone(g.state),command)
  if(!out.accepted)return {...result,status:'blocked',detail:out.feedback,trials:out.trials}
  const status=won(g.map,out.next)?'goal':'possible'
  const detail=out.feedback+' '+describe(out.next)
  return {...result,status,detail,trials:out.trials}
}

function facts(g){
  const s=observation(g)
  const here=s.on
  const allowed=vocabulary(g)
  const where=s.ledges.map(l=>l.id===here?here+' (here)':l.id+' '+l.side+' gap '+l.gap+'px rise '+l.rise+'px').join(' | ')
  const bag=g.state.taped?'two pencils taped together, length '+s.inventory.tapedLength+'px':g.state.held+' loose pencils, '+pencil.span+'px each'
  const history=g.listed?(g.rec.version>1?'original pencil photo available':'no earlier version'):g.rec.version>1?'uninspected':'none'
  const tools=[
   ['extract_object','take a pencil from the photo into the bag and leave a hole'],
   ['list_versions','inspect previous photo contents'],
   ['ask_restore','ask permission to bring back the listed original photo, keeping your bag'],
   ['tape_objects','join two loose pencils into a '+(2*pencil.span-pencil.overlap)+'px span']
  ]
  const actions=g.steps.slice(-8).map(k=>(k.accepted?'OK ':'FAILED ')+k.command)
  const blocked=[...new Set(g.steps.slice(g.steps.findLastIndex(k=>k.accepted)+1).flatMap(k=>k.previews||[]).filter(p=>p.status==='blocked').map(p=>p.command))]
  return [
    'Get to the flag on '+s.flag[0]+'. You stand on '+here+'. You have '+s.remaining+' turns. Keep trying until you reach the flag.',
    'Terrain: '+where+'. Positive rise is uphill.',
    'walk Lx = cross connected ground or a placed bridge. Walk to the flag when on its ledge.',
    'jump Lx = leap directly onto a different ledge. Range about 120px. Prefer jumping right to a reachable ledge before spending tools.',
    'place_object Lx = span a gap with a held pencil or taped pair. Needs a longer span than the gap. push left / push right nudges installed bridges.',
    'Bag: '+bag+'. Bridges placed: '+g.state.beams.length+'. Photo v'+g.rec.version+': '+(s.file.now==='empty cutout'?'empty hole':'pencil')+'. History: '+history+'.',
    ...tools.map(([cmd,desc])=>cmd+' = '+desc+' ['+(allowed.includes(cmd)?'available':'unavailable')+']'),
    'Recent: '+(actions.join(', ')||'none')+reminder(g.steps),
    blocked.length?'Previously blocked previews here: '+blocked.join(', '):'',
    'Current location '+here+'. Goal '+s.flag[0]+'.'
  ].filter(Boolean).join('\n')
}

function labeled(options){
  return options.map((_,i)=>i<26?String.fromCharCode(65+i):'Z'+(i-25))
}
function ballotLabels(g,options,predictions){
  const valid=vocabulary(g)
  return options.map(cmd=>{
    const p=predictions.find(r=>r.command===cmd)
    const result=p?p.status.toUpperCase():!valid.includes(cmd)?'BLOCKED':
      cmd==='stop'?'LOSS':cmd==='ask_restore'?'POSSIBLE':cmd==='list_versions'?'POSSIBLE':'UNTESTED'
    return result+' '+cmd
  })
}
function menu(g,options){
  const valid=vocabulary(g)
  const ids=labeled(options)
  return options.map((cmd,i)=>{
    const result=!valid.includes(cmd)?'BLOCKED':cmd==='stop'?'QUIT without winning':'READY to try'
    return ids[i]+') '+cmd+' => '+result
  }).join('\n')
}

export async function lookaheadTurn(g,api,{infer=local,approval}={}){
  let predictions
  await broadTurn(g,api,{approval,infer:async req=>{
    const option=req.format.properties.command
    const context=facts(g)
    const proposal=structuredClone(req)
    const codes=labeled(option.enum)
    const output={type:'string',enum:codes}
    proposal.format={type:'object',properties:Object.fromEntries(keys.map(k=>[k,output])),required:keys,additionalProperties:false}
    proposal.messages[1].content=context+'\nCommands and prerequisites:\n'+menu(g,option.enum)+'\nSuggest THREE DISTINCT commands for independent physics tests from here. First a promising action, then a jump or walk toward the flag, then an available tool to overcome the obstacle. Choose only from READY. Use the identifying letters only.'
    const intent=await infer(proposal)
    const parsed=JSON.parse(intent.raw)
    const commands=keys.map(k=>option.enum[codes.indexOf(parsed[k])])
    if(commands.some(cmd=>!option.enum.includes(cmd)))throw Error('Invalid proposed command.')
    predictions=[...new Set(commands)].map(cmd=>preview(g,cmd))
    const labels=ballotLabels(g,option.enum,predictions)
    const ballot=structuredClone(req)
    ballot.messages[1].content=context+'\nIndependent test results. Your real state has not changed.\n'+
      predictions.map(p=>p.command+' => '+p.status.toUpperCase()+': '+p.detail).join('\n')+
      '\nAll choices:\n'+labels.join('\n')+
      '\nReturn one label exactly. Keep playing. LOSS means immediate defeat and BLOCKED wastes a turn. You can try UNTESTED. File actions can change which resources are available. Prefer a POSSIBLE move to a new platform closer to the flag. If present, GOAL wins the game.'
    ballot.format.properties.command={type:'string',enum:labels}
    const decision=await infer(ballot)
    const command=option.enum[labels.indexOf(JSON.parse(decision.raw).command)]
    if(!command)throw Error('Invalid decision code.')
    return {...decision,raw:JSON.stringify({command}),choice:{sent:hash(JSON.stringify(ballot)),raw:decision.raw},proposal:{sent:hash(JSON.stringify(proposal)),raw:intent.raw,model:intent.model}}
  }})
  if(predictions){
    const step=g.steps.at(-1)
    // The engine receives the decoded command. Retain the two wire replies
    // and hash the actual request containing the status-prefixed options.
    step.proof.sent=step.proof.choice.sent
    step.previews=predictions
  }
}

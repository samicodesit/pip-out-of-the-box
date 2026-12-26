export function mismatch(step){
 const bridge=step?.bridge
 if(!bridge)return
 return [...(step.previews||[]),...(step.remembered||[])].find(p=>
   p.command===bridge.command && p.gap===bridge.gap && p.status==='blocked' && p.gap>p.length
 )
}

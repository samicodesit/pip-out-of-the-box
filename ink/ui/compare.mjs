// The last solved draft belongs to this editor tab. Only compare drawings
// with identical tools and identical start and goal. Nothing goes to Box.
export function attempt(draft, g) {
 if(g?.stage!=='solved'||!g.frames?.length||g.edit)return
 const steps=g.steps.filter(s=>s.action!=='human')
 return {base:draft.image,ink:draft.lines,kit:!!g.kit,
  bounds:[g.w,g.h,...g.start,...g.goal].join(','),
  moves:steps.length,tools:steps.filter(s=>s.action==='extract_object'&&s.accepted).map(s=>s.target||'pencil'),
  actions:steps.map(s=>s.command).join('|'),jumps:steps.filter(s=>s.action==='jump'&&s.accepted).length,
  path:g.frames.map(([x,y])=>[x,y])}
}

export function comparison(before,after){
 if(!before||!after||before.base!==after.base||before.kit!==after.kit||
    before.bounds!==after.bounds||before.ink===after.ink)return
 const difference=before.moves-after.moves
 const pencils=a=>a.tools.filter(t=>t==='pencil').length
 const saved=pencils(before)-pencils(after)
 const phrase=(n,s)=>n+' '+s+(n===1?'':'s')
 const jumps=after.jumps-before.jumps
 const detail=saved>0&&jumps>0
   ?difference>0?'Your edit saved '+phrase(difference,'move')+' and '+(saved===2?'both pencils':'one pencil')+'.':'Pip jumped instead and saved '+(saved===2?'both pencils':'one pencil')+'.'
   :difference>0?'Your edit saved '+phrase(difference,'move')+'.'
   :difference<0?'Your edit added '+phrase(-difference,'move')+'.'
   :before.actions===after.actions?'Pip chose the same moves.':'Pip found another route in the same number of moves.'
 return {before,after,detail}
}

export function paths(c,{before,after}){
 c.save()
 c.lineJoin='round'
 c.lineCap='round'
 function trace(points,color,width,dash){
   c.beginPath()
   // Positions are sampled from actual physics frames. Remove dwell frames
   // so the dash cadence is independent of the planner and network speed.
   let start=true,prev
   for(const [x,y] of points){
     if(prev&&prev[0]===x&&prev[1]===y)continue
     if(start)c.moveTo(x,y)
     else c.lineTo(x,y)
     start=false
     prev=[x,y]
   }
   c.setLineDash(dash)
   c.strokeStyle=color
   c.lineWidth=width
   c.stroke()
 }
 trace(before.path,'#fff9e8',7,[6,9])
 trace(before.path,'#b63b1f',4,[6,9])
 trace(after.path,'#fff9e8',7,[])
 trace(after.path,'#04665f',3.6,[])
 c.restore()
}

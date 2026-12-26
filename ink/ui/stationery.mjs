// Draw directly into the simulated polygons. The longest edge sets the
// local coordinate system, including for a tilted ruler or a loose eraser.
export function stationery(c,points,name){
 if(!points.length)return
 const path=new Path2D()
 let size=0,origin,angle
 for(const [i,p] of points.entries()){
   if(!i)path.moveTo(...p)
   else path.lineTo(...p)
   const q=points[(i+1)%points.length]
   const dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy)
   if(length>size){size=length;origin=p;angle=Math.atan2(dy,dx)}
 }
 if(!size)return
 path.closePath()
 const middle=points.reduce(([x,y],[a,b])=>[x+a/points.length,y+b/points.length],[0,0])
 c.save()
 c.lineWidth=2.3
 c.lineJoin='round'
 c.strokeStyle='#172827'
 c.stroke(path)
 c.fillStyle=name==='ruler'?'#86dac0':'#ff8292'
 c.fill(path)
 c.clip(path)
 c.translate(...middle)
 c.rotate(angle)
 if(name==='ruler'){
  c.fillStyle='#beffea'
  c.fillRect(-size/2,-3,size,2)
  c.fillStyle='#174939'
  for(let i=0;i<size-5;i+=5)c.fillRect(i-size/2+4,-3,1.1,i%10?2.3:4.7)
 }else{
  c.fillStyle='#fff5d5'
  c.fillRect(-size/4,-22,size/2,44)
  c.fillStyle='#68293335'
  c.fillRect(-size/2,10,size,6)
  c.strokeRect(-size/4,-22,size/2,44)
  c.fillStyle='#ee634a'
  c.fillRect(-5,-6,10,5)
 }
 c.restore()
}
const center=poly=>poly.reduce(([x,y],[a,b])=>[x+a/poly.length,y+b/poly.length],[0,0])
export function bind(c,polygons,materials){
 const sticks=polygons.filter((_,i)=>materials?.[i]!=='eraser')
 if(sticks.length!==2)return
 const [a,b]=sticks.map(center)
 const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)
 if(!len)return
 const along=([x,y])=>((x-a[0])*dx+(y-a[1])*dy)/len
 const end=Math.max(...sticks[0].map(along))
 const start=Math.min(...sticks[1].map(along))
 if(end-start<3||end-start>26||Math.abs(dy)>len*.65)return
 c.save()
 c.translate(...a)
 c.rotate(Math.atan2(dy,dx))
 c.translate((start+end)/2,0)
 c.rotate(-.08)
 c.fillStyle='#fff0b0ed'
 c.fillRect(-10,-6,20,12)
 c.strokeStyle='#77552a'
 c.strokeRect(-10,-6,20,12)
 c.restore()
}
export function ledge(c,{line:[x,y,x2,y2],width},pending){
 c.save()
 c.lineCap=c.lineJoin='round'
 c.beginPath()
 c.moveTo(x,y)
 c.lineTo(x2,y2)
 if(pending){
  c.strokeStyle='#fffbea'
  c.lineWidth=width+4
  c.stroke()
  c.setLineDash([6,8])
 }
 c.lineWidth=width
 c.strokeStyle='#d32b38'
 c.stroke()
 if(pending){
  const down=y<90? -1:1
  c.translate((x+x2)/2,(y+y2)/2)
  c.scale(1,down)
  c.setLineDash([])
  c.beginPath()
  c.moveTo(-26,-62)
  c.quadraticCurveTo(6,-53,2,-17)
  c.lineTo(-8,-27)
  c.moveTo(2,-17)
  c.lineTo(13,-28)
  c.strokeStyle='#fffbea'
  c.lineWidth=7
  c.stroke()
  c.strokeStyle='#c42830'
  c.lineWidth=3.5
  c.stroke()
 }
 c.restore()
}

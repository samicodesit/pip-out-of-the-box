// Pip artwork shared with Canyon Escape (canyon/art.mjs).
const TAU=Math.PI*2,ink='#182427',white='#fffcf0',orange='#fc5329'

function oval(c,x,y,w,h,fill,rot=0){
 c.fillStyle=fill;c.beginPath();c.ellipse(x,y,w,h,rot,0,TAU);c.fill()
}
function path(c,pts,fill,stroke,width=1){
 c.beginPath();for(const [x,y] of pts)c.lineTo(x,y)
 if(fill){c.closePath();c.fillStyle=fill;c.fill()}
 if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
}
function line(c,x,y,X,Y,col,w=1){path(c,[[x,y],[X,Y]],null,col,w)}

export function pip(c,x,y,t,speed,jumping,emotion,mobile){
 const move=Math.min(1,Math.abs(speed)/4)
 const stride=Math.sin(t*18)*move
 const breath=Math.sin(t*4)*.03,blink=(t%3.4>3.27)
 const happy=emotion==='happy'
 const worried=emotion==='worry'
 const up=happy?Math.max(0,Math.sin(t*6))*7:0
 const scale=mobile?1.53:1
 const floor=y+10
 if(floor>235)oval(c,x,floor,17*scale,2.5*scale,'#16272748')
 c.save();c.translate(x,floor-up);c.scale(scale,scale)
 for(const dir of [-1,1]){
   const u=dir*stride,xx=dir*5+u*5,yy=-2-Math.max(0,u)*4-(jumping?3:0)
   line(c,dir*4,-9,xx,yy,ink,3.4)
   oval(c,xx+1,yy,4.7,2.25,ink,dir*.15+stride*.3)
 }
 c.translate(0,-17-Math.abs(stride)*1.8)
 c.rotate(.10*move+(worried?.18:0)+(happy?Math.sin(t*5)*.12:0))
 c.scale(1-breath,1+breath)
 const flap=Math.sin(t*7)*2
 path(c,[[-8,4],[-18,4+flap],[-29,1+flap],[-26,6+flap],[-30,10+flap],[-16,11+flap*.3],[-7,8]],'#cc3319')
 path(c,[[-9,4],[-18,4+flap],[-29,1+flap],[-27,5+flap],[-14,8]],orange)
 line(c,-21,4+flap,-21,9+flap,white,1.5)
 c.beginPath();c.moveTo(-2,-11);c.quadraticCurveTo(-3,-22,-12,-22+flap*.6)
 c.moveTo(-2,-11);c.quadraticCurveTo(-1,-23,5,-24+flap*.3)
 c.strokeStyle=ink;c.lineWidth=2.2;c.stroke()
 oval(c,-12,-22+flap*.6,2.2,1.7,ink)
 oval(c,-1,7,10,7,ink)
 for(let i=0;i<26;i++){
  const a=i/26*TAU
  oval(c,Math.cos(a)*12,Math.sin(a)*11-2,2.1+Math.sin(i)*.45,2,ink)
 }
 oval(c,0,-2,13,12,ink)
 path(c,[[-10,7],[-2,9],[10,7],[9,10],[0,12],[-10,10]],orange)
 for(const dx of [-3,7]){
  if(blink||happy){
    c.beginPath();c.moveTo(dx-2.8,-3);c.quadraticCurveTo(dx,-3-(happy?5:0),dx+3,-3);c.strokeStyle=white;c.lineWidth=1.6;c.stroke()
  }else{
    oval(c,dx,-3,4.25,6.1,white)
    oval(c,dx+(worried?1:1.55),-3+(worried?2:jumping?-1.5:0),1.9,3,ink)
    oval(c,dx+.88,-4+(worried?2:jumping?-1.5:0),.55,.65,white)
  }
 }
 oval(c,-9,1,2.3,1.15,'#ed774c',-.3)
 if(worried)oval(c,3,4,1.2,1.45,white)
 for(const d of [-1,1]){
  const h=happy||jumping?-4:7+stride*3*d
  line(c,d*10,5,d*15,h,ink,3);oval(c,d*15,h,2,2,ink)
 }
 c.restore()
}

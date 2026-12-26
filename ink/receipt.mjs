import {PDFDocument,StandardFonts,rgb} from 'pdf-lib'
export async function makeReceipt(g,mode){
 const pdf=await PDFDocument.create()
 pdf.setTitle('Pip crossed your drawing')
 pdf.setAuthor('Pip')
 const page=pdf.addPage([804,656])
 const bold=await pdf.embedFont(StandardFonts.HelveticaBold)
 const note=await pdf.embedFont(StandardFonts.TimesRomanBoldItalic)
 const bg=rgb(1,.982,.92),ink=rgb(.08,.15,.15),teal=rgb(.05,.4,.36),orange=rgb(1,.34,.15)
 const text=(s,x,y,size,font=bold,color=ink)=>page.drawText(s,{x,y,size,font,color})
 const rect=(x,y,width,height,color)=>page.drawRectangle({x,y,width,height,color})
 rect(0,0,804,656,bg)
 text('OUT OF THE BOX     /     PIP’S SKETCHBOOK',42,616,12,bold,teal)
 text('I made it across your drawing!',40,556,40,note)
 // Small JPEGs may occupy a slice of a shared Node allocation. pdf-lib reads
 // the header from the beginning of its array buffer, so provide exact bytes.
 const photo=await pdf.embedJpg(Uint8Array.from(Buffer.from(g.map.image.split(',')[1],'base64')))
 const scale=Math.min(720/g.map.w,384/g.map.h),width=g.map.w*scale,height=g.map.h*scale
 rect(40,132,724,388,rgb(1,1,1))
 const dx=402-width/2,dy=326-height/2
 page.drawImage(photo,{x:dx,y:dy,width,height})
 const point=([x,y])=>({x:dx+x*scale,y:dy+height-y*scale})
 if(g.edit){
  const {line,width}=g.edit
  page.drawLine({start:point(line),end:point(line.slice(2)),thickness:width*scale,color:rgb(.83,.17,.22),lineCap:1})
 }
 const [, ,shapes,materials]=g.frames.at(-1)
 for(const [index,shape] of shapes.entries()){
  const hue=({ruler:teal,eraser:rgb(.88,.27,.39)})[materials?.[index]]||rgb(.9,.6,.03)
  for(let i=0;i<shape.length;i++){
    page.drawLine({start:point(shape[i]),end:point(shape[(i+1)%shape.length]),thickness:2,color:hue})
  }
 }
 for(const [i,p] of g.frames.entries())if(i%3===0)page.drawCircle({...point(p),size:2.1,color:teal})
 const end=point(g.frames.at(-1))
 page.drawCircle({...end,size:10,color:ink})
 for(const s of [-3,4])page.drawCircle({x:end.x+s,y:end.y+1,size:2.5,color:rgb(1,1,1)})
 page.drawLine({start:end,end:{x:end.x,y:end.y+49},thickness:1.6,color:ink})
 rect(end.x-20,end.y+35,20,13,orange)
 const restored=g.rec.version>=3
 text(g.edit?'Thanks for the extra ledge.':restored?'Thanks for bringing the photo back.':'Thanks for drawing me a way out.',42,80,25,note,teal)
 text('Pip',700,74,35,note,orange)
 const jumps=g.steps.filter(s=>s.accepted&&s.action==='jump').length
 text(g.decisions+' decisions     /     '+jumps+' jumps     /     '+g.state.used+' pencils     /     pencil.jpg v'+g.rec.version+'     /     '+mode,42,38,12)
 return Buffer.from(await pdf.save())
}

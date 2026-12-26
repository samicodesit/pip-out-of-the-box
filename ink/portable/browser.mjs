// Inlined by portableScript(). Everything used by this function, including
// the worker entry point, must be available inside a standalone HTML file.
export function install(createEngine) {
  function serve(factory) {
    const {width,dispatch}=factory()
    self.onmessage=async ({data:[url,body]})=>{
      try { self.postMessage({value:await dispatch(url,body)}) }
      catch (err) { self.postMessage({error:err.message}) }
    }
    self.postMessage(width)
  }

  async function connect() {
    // Blob workers keep expensive Matter.js rollouts off the drawing thread.
    if (typeof Worker==='function') {
      let url,worker
      try {
        const source='('+serve.toString()+')('+createEngine.toString()+')'
        url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
        worker=new Worker(url)
        const width=await new Promise((resolve,reject)=>{
          const timeout=setTimeout(reject,4000)
          worker.onmessage=e=>{clearTimeout(timeout);resolve(e.data)}
          worker.onerror=()=>{clearTimeout(timeout);reject()}
        })
        function dispatch(path,body) {
          return new Promise((resolve,reject)=>{
            worker.onmessage=({data})=>data.error ? reject(Error(data.error)) : resolve(data.value)
            worker.onerror=()=>{
              worker.terminate()
              ready=null
              reject(Error('Practice stopped. Start this drawing again.'))
            }
            worker.postMessage([path,body],body?.data ? [body.data.buffer] : [])
          })
        }
        return {width,dispatch}
      } catch {
        // Some file viewers block blob workers. Use the same engine locally.
        worker?.terminate()
      } finally {
        if (url) URL.revokeObjectURL(url)
      }
    }
    const {width,dispatch}=createEngine()
    return {width,dispatch:async (...args)=>structuredClone(await dispatch(...args))}
  }

  async function raster(image,w,preview) {
    if (typeof image!=='string' || !/^data:image\/(png|jpeg|webp);base64,/.test(image)) {
      throw Error('Use a PNG, JPEG or WebP of your drawing.')
    }
    const photo=new Image()
    photo.src=image
    await photo.decode()
    const {naturalWidth:x,naturalHeight:y}=photo
    const h=Math.round(w*y/x)
    if (x*y>18e6 || Math.min(x,y)<64 || Math.max(x,y)/Math.min(x,y)>4 || h<90 || h>1500) {
      return {image,w:x,h:y,error:'Use a clear landscape photo of your page.'}
    }
    const canvas=document.createElement('canvas')
    canvas.width=w
    canvas.height=h
    const c=canvas.getContext('2d')
    c.fillStyle='white'
    c.fillRect(0,0,w,h)
    c.imageSmoothingQuality='high'
    c.drawImage(photo,0,0,w,h)
    const rgba=c.getImageData(0,0,w,h).data
    // Keep the scanner's original RGB pixel layout and threshold logic.
    const data=new Uint8Array(w*h*3)
    for (let i=0,j=0;i<rgba.length;i+=4) {
      data[j++]=rgba[i]
      data[j++]=rgba[i+1]
      data[j++]=rgba[i+2]
    }
    const display=preview?'':canvas.toDataURL('image/jpeg',.91)
    canvas.width=0
    return {image:display,data,h}
  }

  // One queue per tab. Concurrent clicks cannot interleave two turns, and a
  // stale request receives the current snapshot without spending another turn.
  let ready,queue=Promise.resolve()
  window.pipLocal=(url,data)=>{
    const call=queue.then(async ()=>{
      const {dispatch,width}=await (ready??=connect())
      if (url==='/start'||url==='/preview') {
        const body=await raster(data.image,width,url==='/preview')
        return dispatch(url,{...body,kit:data.kit===true})
      }
      return dispatch(url,data)
    })
    queue=call.then(()=>{},()=>{})
    return call
  }
}

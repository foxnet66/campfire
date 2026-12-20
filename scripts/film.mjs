// The long take follows the same clock as the interactive scene.
// The older short cut remains available for the first day.
import {DURATION} from '../src/score.js'
import {launchChrome} from './browser.mjs'
import {pathToFileURL} from 'node:url'
import {appendFile,writeFile,mkdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
const wallpaper=process.argv.includes('--wallpaper')
const W=Number(process.env.W||(wallpaper?2880:1920)),H=Number(process.env.H||(wallpaper?1800:1080))
const story=wallpaper||process.argv.includes('--story'),fps=30
const frames=story?Math.round(fps*DURATION):Number(process.env.FRAMES||840)
const work=wallpaper?'.dream-loop/wallpaper.hevc':story?'.dream-loop/three-days.h264':'.dream-loop/take.h264'
await mkdir('.dream-loop',{recursive:true})
await writeFile(work,'')
const browser=await launchChrome('--disable-background-timer-throttling','--disable-renderer-backgrounding')
try{
  const page=await browser.newPage({viewport:{width:W,height:H}})
  page.on('console',m=>{if(m.type()!=='warning')console.log(m.text().slice(-800))})
  page.on('pageerror',console.error)
  await page.exposeFunction('savePart',part=>appendFile(work,Buffer.from(part,'base64')))
  await page.goto(pathToFileURL('dist/campfire.html').href+'?review&t=0.62&scale=1')
  await page.waitForFunction(()=>window.campfire?.frames>=4,null,{timeout:20000})
  await page.evaluate(async({W,H,frames,fps,story,wallpaper})=>{
    const b=window.campfire,screen=document.querySelector('canvas')
    b.renderer.setAnimationLoop(null)
    const config={width:W,height:H,bitrate:23_000_000,framerate:fps,latencyMode:'realtime',
      ...(wallpaper?{codec:'hvc1.1.6.L150.B0',hevc:{format:'annexb'}}
        :{codec:'avc1.64002a',avc:{format:'annexb'}})}
    const {supported}=await VideoEncoder.isConfigSupported(config)
    if(!supported)throw Error(config.codec+' encoding unavailable')
    let queue=[],failure,encoded=0
    const encoder=new VideoEncoder({output(chunk){
      const bytes=new Uint8Array(chunk.byteLength)
      chunk.copyTo(bytes)
      queue.push(bytes)
      encoded++
    },error(err){failure=err.message}})
    encoder.configure(config)
    const flush=async()=>{
      await encoder.flush()
      const array=new Uint8Array(await new Blob(queue).arrayBuffer())
      let part=''
      for(let j=0;j<array.length;j+=32768)part+=String.fromCharCode(...array.subarray(j,j+32768))
      await window.savePart(btoa(part))
      queue=[]
    }
    // A monotone Hermite curve holds the two golden hours in frame.
    const keys=[[0,17.58],[3.6,17.97],[6.5,18.96],[10.9,24],[14.5,29.24],
      [18.8,30.60],[20.7,31.28],[23.6,36],[26.5,40.90],[28,41.58]]
    const m=keys.slice(1).map(([t,h],i)=>(h-keys[i][1])/(t-keys[i][0]))
    const v=keys.map((_,i)=>i===0?m[0]:i===m.length?m[i-1]:2*m[i-1]*m[i]/(m[i-1]+m[i]))
    function hour(t){
      const i=Math.max(0,keys.findIndex(k=>k[0]>t)-1)
      const [x,y]=keys[i],dt=keys[i+1][0]-x
      const u=(t-x)/dt,k=u*u
      return y+(3-2*u)*k*(keys[i+1][1]-y)+dt*((k-2*u+1)*u*v[i]+(u-1)*k*v[i+1])
    }
    const dissolve=document.createElement('canvas')
    dissolve.width=W;dissolve.height=H
    const editor=dissolve.getContext('2d',{alpha:false})
    function longTake(t){
      const theta=t*2*Math.PI*fps/frames
      const ease=(a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u)}
      const ember=ease(109,124)*(1-ease(130,142.8))
      const coming=ease(77,98)*(1-ease(106,116))
      // A restrained move into the last coal, then back out at dawn.
      const pose={
        pan:.113*Math.sin(theta*2)+.052*Math.sin(theta)+.16*ember,
        lift:-.035*(1-Math.cos(theta*3))-.064*coming+.14*ember,
        zoom:1-.06*(1-Math.cos(theta*2))-.244*ember+.047*coming
      }
      // Keep the horizon and the objects behind desktop icons stationary.
      b.frame(t,undefined,wallpaper?{pan:0,lift:0,zoom:1}:pose)
      if(t<frames/fps-2.8)return screen
      // Advection never resets in the interactive scene. For the finite
      // clip, blend two moving skies and flames at identical solar times.
      editor.globalAlpha=1
      editor.drawImage(screen,0,0)
      b.draw(0,t-frames/fps)
      editor.globalAlpha=ease(frames/fps-2.8,frames/fps)
      editor.drawImage(screen,0,0)
      return dissolve
    }
    for(let i=0;i<frames;i++){
      const s=i*28/frames,angle=s*Math.PI/14
      const pose={pan:.123*Math.sin(angle),lift:-.065*(1-Math.cos(angle)),zoom:1-.13*Math.sin(angle)}
      if(!story)b.frame(s+.62,hour(s),pose)
      const frame=new VideoFrame(story?longTake(i/fps):screen,{timestamp:Math.round(1e6*i/fps),duration:Math.round(1e6/fps)})
      encoder.encode(frame,{keyFrame:i%60===0});frame.close()
      if(failure)throw Error(failure)
      if(encoder.encodeQueueSize>8)await encoder.flush()
      if(i%60===59){await flush();console.log((i+1)+' / '+frames)}
    }
    if(failure)throw Error(failure)
    await flush();encoder.close()
    if(encoded!==frames)throw Error(`Expected ${frames} frames, encoded ${encoded}`)
  },{W,H,frames,fps,story,wallpaper})
}finally{await browser.close()}
const music=process.argv.includes('--music')
const duration=frames/fps
const intro=Math.min(5,duration/2),outro=Math.min(3,duration/2)
const mix=wallpaper?['-an','-tag:v','hvc1']:story?[
  '-i','audio/campfire.mp3','-map','0:v:0','-map','1:a:0','-t',String(duration),'-c:a','aac','-b:a','256k'
]:music?[
  '-stream_loop','-1','-i','audio/Rubato晨光.mp3','-map','0:v:0','-map','1:a:0',
  '-t',String(duration),'-c:a','aac','-b:a','256k',
  '-af',`volume=0.65,afade=t=in:d=${intro}:curve=qsin,afade=t=out:st=${duration-outro}:d=${outro}:curve=qsin`
]:['-an']
execFileSync('ffmpeg',[
  '-hide_banner','-loglevel','error','-y','-r',String(fps),'-f',wallpaper?'hevc':'h264','-i',work,
  ...mix,'-vcodec','copy','-movflags','+faststart',
  process.env.FILE||(wallpaper?'.dream-loop/Campfire.mp4':story?'campfire-story.mp4':music?'campfire-rubato.mp4':'campfire.mp4')
],{stdio:'inherit'})

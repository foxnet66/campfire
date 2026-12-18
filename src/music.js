import master from '../audio/campfire.mp3?inline'
import {DURATION,wrap} from './score.js'

// Use the same decoded stereo programme for play, loop and tape travel.
// Before the first gesture, a quiet preview advances on the display clock.
// Once unlocked, elapsed audio samples are the only clock, even on a slow GPU.
export function transport(initial=0,paused=false){
  let base=initial,epoch=performance.now()/1000
  let ctx,bus,buffer,voice,loading,muted=false,drag=false
  let lastGrain=-1,grains=0,failed=false
  const clock=()=>voice?ctx.currentTime:performance.now()/1000
  const time=()=>base+((paused||drag)?0:clock()-epoch)
  function stop(){
    base=time()
    if(voice){
      const now=ctx.currentTime
      voice.fader.gain.cancelScheduledValues(now)
      voice.fader.gain.setTargetAtTime(0,now,.009)
      voice.node.stop(now+.055)
      voice=null
    }
    epoch=clock()
  }
  function play(){
    if(paused||drag||voice||!buffer||ctx.state!=='running')return
    base=time()
    const node=ctx.createBufferSource(),fader=ctx.createGain()
    voice={node,fader}
    node.buffer=buffer
    node.loop=true
    // Compensate for a possible one-sample MP3 resampling discrepancy.
    node.playbackRate.value=buffer.duration/DURATION
    node.connect(fader).connect(bus)
    epoch=ctx.currentTime
    fader.gain.setValueAtTime(0,epoch)
    fader.gain.linearRampToValueAtTime(1,epoch+.055)
    node.start(epoch,wrap(base)*node.playbackRate.value)
  }
  function unlock(){
    if(failed)return
    try{
      if(!ctx){
        ctx=new AudioContext()
        bus=ctx.createGain()
        bus.connect(ctx.destination)
        ctx.onstatechange=play
      }
      if(ctx.state!=='running')ctx.resume().then(play).catch(()=>{})
      loading??=fetch(master).then(r=>r.arrayBuffer()).then(data=>ctx.decodeAudioData(data))
        .then(audio=>{buffer=audio;play()})
        .catch(e=>{loading=null;console.warn('Soundtrack unavailable',e)})
    }catch(e){failed=true;console.warn('Audio unavailable',e)}
  }
  // Reverse just the part under the cursor. Overlap short, softened grains
  // with a falling playback rate to evoke a tape slowing down on release.
  function rewind(from,delta){
    if(!buffer||delta<.002||ctx.currentTime-lastGrain<.056)return
    const now=lastGrain=ctx.currentTime
    const rate=1.38+Math.min(2.36,Math.sqrt(delta)*1.44)
    const span=.169
    const n=Math.ceil(buffer.sampleRate*rate*span)
    const slice=ctx.createBuffer(buffer.numberOfChannels,n,buffer.sampleRate)
    const end=Math.floor(wrap(from)*buffer.length/DURATION)
    for(let c=0;c<slice.numberOfChannels;c++){
      const src=buffer.getChannelData(c),dst=slice.getChannelData(c)
      for(let i=0;i<n;i++)dst[i]=src[(end+src.length-i)%src.length]
    }
    const node=ctx.createBufferSource(),fade=ctx.createGain()
    node.buffer=slice
    node.playbackRate.setValueAtTime(rate,now)
    node.playbackRate.exponentialRampToValueAtTime(.62,now+span)
    fade.gain.setValueAtTime(0,now)
    fade.gain.linearRampToValueAtTime(.44,now+.017)
    fade.gain.linearRampToValueAtTime(.31,now+.073)
    fade.gain.linearRampToValueAtTime(0,now+span)
    node.connect(fade).connect(bus)
    node.start(now);node.stop(now+span+.005)
    grains++
  }
  function begin(){
    if(drag)return
    stop();drag=true
  }
  function seek(t,effect=true){
    const wasDragging=drag
    begin()
    const before=wrap(base)
    if(effect&&t<before)rewind(base,before-t)
    base+=Math.min(DURATION-.0001,Math.max(0,t))-before
    if(!wasDragging)end()
  }
  function end(){
    if(!drag)return
    drag=false;epoch=clock();play()
  }
  function setPaused(value){
    if(paused===value)return
    stop();paused=value;play()
  }
  function mute(){
    muted=!muted
    if(bus)bus.gain.setTargetAtTime(muted?0:1,ctx.currentTime,.023)
  }
  return {time,unlock,begin,seek,end,setPaused,mute,
    get paused(){return paused},get dragging(){return drag},
    get playing(){return !!voice&&ctx.state==='running'},get grains(){return grains}}
}

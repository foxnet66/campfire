import {DURATION,wrap} from './score.js'

const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')

export function controls(player,reset,review){
  const bar=document.querySelector('#bar')
  const scrub=document.querySelector('#seek')
  const elapsed=document.querySelector('#elapsed')
  const button=document.querySelector('#toggle')
  // Keep paused deep links and review captures free of overlays.
  let soundHint
  if(!review&&!player.paused&&window.AudioContext){
    soundHint=document.querySelector('#sound-hint')
    soundHint.classList.add('visible')
    // A touch on the hint can synthesize a click on the newly revealed slider.
    document.querySelector('canvas').addEventListener('touchend',e=>{
      if(bar.classList.contains('visible')&&e.cancelable)e.preventDefault()
    },{once:true,passive:false})
  }
  scrub.max=DURATION
  document.querySelector('#length').textContent=stamp(DURATION)
  let timer,last=-1,stopped=null
  function hide(){
    if(player.dragging)return
    if(bar.contains(document.activeElement))document.activeElement.blur()
    bar.classList.remove('visible')
  }
  function show(){
    clearTimeout(timer)
    bar.classList.add('visible')
    timer=setTimeout(hide,3500)
  }
  function toggle(){
    player.setPaused(!player.paused)
    show()
  }
  function tap(){
    if(bar.classList.contains('visible'))hide()
    else show()
  }
  function tick(seconds){
    const t=wrap(seconds)
    if(soundHint&&(player.playing||player.paused)){
      soundHint.classList.remove('visible')
      soundHint=null
    }
    if(stopped!==player.paused){
      stopped=player.paused
      bar.classList.toggle('paused',stopped)
      button.setAttribute('aria-label',stopped?'Play':'Pause')
    }
    if(!player.dragging)scrub.value=t
    scrub.style.setProperty('--pos',Number(scrub.value)/DURATION*100+'%')
    if(Math.floor(t)!==last){
      elapsed.value=stamp(t)
      scrub.setAttribute('aria-valuetext',stamp(t)+' of '+stamp(DURATION))
      last=Math.floor(t)
    }
  }
  if(!review){
    const unlock=()=>player.unlock()
    window.addEventListener('pointerdown',unlock,{capture:true})
    window.addEventListener('pointerup',unlock,{capture:true})
    window.addEventListener('keydown',e=>{if(!e.metaKey&&!e.ctrlKey&&!e.altKey)unlock()},{capture:true})
  }
  button.onclick=()=>{toggle();button.blur()}
  bar.onpointermove=show
  bar.onfocusin=show
  scrub.onpointerdown=e=>{
    scrub.setPointerCapture(e.pointerId)
    player.begin()
    show()
  }
  scrub.oninput=()=>{player.seek(Number(scrub.value));show()}
  scrub.onlostpointercapture=scrub.onpointercancel=scrub.onpointerup=()=>{
    player.end()
    show()
  }
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return
    if(e.code==='Tab')show()
    if(e.code==='ArrowLeft'||e.code==='ArrowRight'){
      e.preventDefault()
      player.seek(wrap(player.time())+(e.code==='ArrowLeft'?-5:5))
      show()
    }
    if(e.repeat)return
    if(e.code==='Space'&&e.target!==button){e.preventDefault();toggle()}
    if(e.code==='KeyR')reset()
    if(e.code==='KeyM')player.mute()
    if(e.code==='KeyF')document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.()
    if(e.code==='Escape')hide()
  })
  return {tap,tick}
}

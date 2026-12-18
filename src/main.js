import * as T from 'three'
import {createLogs} from './logs.js'
import {createFire} from './fire.js'
import {createGrass} from './grass.js'
import {makeLand,heightAt} from './land.js'
import {cinema} from './cinema.js'
import {createFirs} from './firs.js'
import {transport} from './music.js'
import {lightning} from './lightning.js'
import {snowpack} from './snowpack.js'
import {evaporation} from './evaporation.js'
import {rainfall} from './rain.js'
import {controls} from './controls.js'
import {atmosphere} from './atmosphere.js'
import {solarClock} from './sun.js'
import {createSky} from './sky.js'
import {makeMountains} from './mountains.js'
import {valleyClouds} from './clouds.js'
import {createForest} from './forest.js'
const query=new URLSearchParams(location.search)
const screen=document.querySelector('canvas'),boot=document.getElementById('boot')

async function start(){
  if(window.campfireTextures){
    T.DefaultLoadingManager.setURLModifier(url=>window.campfireTextures[url.split('textures/').pop()]??url)
  }
  const renderer=new T.WebGLRenderer({canvas:screen,powerPreference:'high-performance',antialias:false})
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const scene=new T.Scene()
  const valley=new T.Scene()
  const cycle=solarClock(scene,renderer)
  const {sun,ambient,light}=cycle
  const sky=createSky(valley,light)
  const camera=new T.PerspectiveCamera(38.43,1,.028,104)
  const desktop=matchMedia('(pointer:fine)').matches
  const shadow=atmosphere(renderer,valley,light,sky.noise,desktop)
  const film=cinema(renderer,Number(query.get('msaa')??(desktop?4:0)),light,sky.noise)
  const fireStrength=3.98,firePulse={value:1}
  const [fire,wood,slopes]=await Promise.all([
    createFire(scene,{intensity:fireStrength},light),createLogs(scene,light),makeMountains(valley,light),makeLand(scene,firePulse,light),
    createFirs(scene,light)
  ])
  const forest=createForest(valley,slopes,light)
  valleyClouds(valley,sky.noise,light)
  const discharge=lightning(valley,light)
  const rain=rainfall(scene,light,desktop)
  const grass=await createGrass(scene,heightAt,light)
  const powder=snowpack(scene,light,desktop)
  const mist=evaporation(scene,light,sky.noise,desktop)
  fire.light.color.setRGB(1,.219,.021)
  fire.light.shadow.mapSize.set(512,512)
  fire.light.shadow.normalBias=.003
  fire.light.shadow.bias=-.0003
  fire.light.shadow.radius=2
  // The target stays on the flames while the camera travels over the surrounding rocks.
  const goal={pan:0,lift:0,zoom:1}
  const view={...goal}
  const clamp=T.MathUtils.clamp
  const pointers=new Map()
  const review=query.has('review')
  const player=transport(Number(query.get('t'))||0,query.has('t'))
  const ui=controls(player,reset,review)
  let frames=0,overrideHour,moved=false
  function zoomBy(scale){goal.zoom=clamp(goal.zoom*scale,.53,1.25)}
  function reset(){Object.assign(goal,{pan:0,lift:0,zoom:1})}
  const span=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y)}
  screen.onpointerdown=e=>{
    screen.setPointerCapture(e.pointerId)
    moved=pointers.size>0
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY})
  }
  screen.onpointermove=e=>{
    const p=pointers.get(e.pointerId)
    if(!p)return
    if(Math.hypot(e.clientX-p.x0,e.clientY-p.y0)>5)moved=true
    const before=pointers.size===2?span():0,dx=e.clientX-p.x,dy=e.clientY-p.y
    p.x=e.clientX;p.y=e.clientY
    if(before>0){zoomBy(before/Math.max(1,span()));return}
    goal.pan=clamp(goal.pan-dx/innerWidth*.85,-.54,.54)
    goal.lift=clamp(goal.lift+dy/innerHeight*.69,-.48,.61)
  }
  screen.onlostpointercapture=screen.onpointercancel=e=>pointers.delete(e.pointerId)
  screen.onpointerup=e=>{
    if(!moved&&pointers.size===1&&pointers.has(e.pointerId)&&e.button===0)ui.tap()
    pointers.delete(e.pointerId)
  }
  screen.addEventListener('wheel',e=>{e.preventDefault();zoomBy(Math.exp(e.deltaY*.0011))},{passive:false})
  screen.ondblclick=reset
  function resize(){
    camera.aspect=innerWidth/innerHeight
    camera.fov=2*T.MathUtils.radToDeg(Math.atan(941/2700*Math.min(1.34,Math.max(1,1.35/camera.aspect))))
    camera.updateProjectionMatrix()
    const scale=Number(query.get('scale'))||Math.min(devicePixelRatio,Math.sqrt((desktop?2900000:1200000)/(innerWidth*innerHeight)))
    const w=Math.round(innerWidth*scale),h=Math.round(innerHeight*scale)
    renderer.setSize(w,h,false);film.size(w,h)
  }
  function draw(dt,seconds=player.time()){
    const ease=1-Math.exp(-dt*11)
    for(const key in view)view[key]+=(goal[key]-view[key])*ease
    const {pan,lift,zoom}=view,aspect=camera.aspect
    const cx=.46*clamp((aspect-.63)/1.14,0,1)
    camera.position.set((cx+Math.sin(pan)*2.25)*zoom,.16+(.735+lift)*zoom,(2.25*Math.cos(pan)-cx*Math.sin(pan))*zoom)
    camera.rotation.set(-.204-lift*.365-(1-zoom)*.07,pan*.88,0,'YXZ')
    camera.updateMatrixWorld()
    const state=cycle.update(seconds,overrideHour)
    discharge(state)
    rain(state,screen.height)
    powder()
    mist()
    ui.tick(seconds)
    fire.update(seconds,camera)
    firePulse.value=fire.light.intensity/fireStrength
    wood.update(seconds);grass.update(seconds,fire.light.intensity)
    sky.update(seconds)
    shadow()
    film.draw(scene,camera,valley,seconds)
    frames++
  }
  if(review){
    window.campfire={scene,cycle,valley,forest,sky,renderer,fire,wood,grass,camera,sun,ambient,goal,view,draw,player,
      seek(t,h){overrideHour=h;player.setPaused(true);player.seek(t,false);draw(0)},
      play(){overrideHour=undefined;player.setPaused(false)},
      frame(t,h,pose){
        Object.assign(view,pose);Object.assign(goal,view)
        this.seek(t,h)
      },
      get frames(){return frames}}
  }
  resize()
  window.addEventListener('resize',resize)
  draw(0)
  boot.style.opacity='0'
  setTimeout(()=>boot.remove(),680)
  let last=performance.now()
  renderer.setAnimationLoop(now=>{
    const dt=clamp((now-last)*.001,.001,.1)
    last=now;draw(dt)
  })
  document.body.dataset.ready='true'
}
start().catch(e=>{console.error(e);boot.textContent='The scene could not load. Check that WebGL 2 is enabled or reload the page.'})

import {launchChrome} from './browser.mjs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {coalAnchor} from '../src/logs.js'
import {DAY,DURATION,STRIKES,POPS,solarHour,fireSoundAt,weatherAt} from '../src/score.js'

assert.ok(coalAnchor[1]<.12&&Math.hypot(coalAnchor[0],coalAnchor[2])<.25)
assert.equal(DAY*3,DURATION)
assert.deepEqual(weatherAt(0),weatherAt(DURATION))
for(let i=0;i<1432;i++){
  const t=i/10,w=weatherAt(t)
  for(const key of ['rain','heat','hail','ice','pack','snow','winter','aurora','melt'])
    assert.ok(w[key]>=0 && w[key]<=1,key+' out of range at '+t)
  if(w.heat===0)assert.equal(fireSoundAt(t),0)
  if(t>32.5 && t<43.5){
    const step=w.heat-weatherAt(t-.1).heat
    assert.ok(step>=0 && step<.014)
  }
  if(w.pack>.5)assert.ok(w.heat>.18 && fireSoundAt(t)>0)
  assert.ok(Math.abs(solarHour(t+DAY)-solarHour(t))<1e-8 ||
            Math.abs(solarHour(t+DAY)-solarHour(t))>23.999999)
}
assert.ok(POPS.every(cue=>weatherAt(cue.t).heat>.12 && fireSoundAt(cue.t)>0))
assert.equal(fireSoundAt(DURATION),fireSoundAt(0))
const browser=await launchChrome('--mute-audio')
try{
  const page=await browser.newPage({viewport:{width:960,height:540},offline:true})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())})
  await page.goto(pathToFileURL('dist/campfire.html').href+'?review&t=0')
  await page.waitForSelector('#boot',{state:'detached'})
  assert.ok(await page.locator('#sound-hint').isHidden())
  const bar=page.locator('#bar'),slider=page.locator('#seek')
  const press=key=>page.keyboard.press(key)
  const time=()=>page.evaluate(()=>campfire.player.time())
  const sample=(t,exact=false)=>page.evaluate(({t,exact})=>{
    // The scrubber stops 0.1 ms before the end. Use the continuous
    // playback clock for the instant when it wraps to the opening.
    if(exact)campfire.draw(0,t)
    else campfire.seek(t)
    const {cycle:{hour,light},fire,sun}=campfire
    return {hour,ice:light.ice.value,hail:light.hail.value,moon:light.moonPower.value,
      aurora:light.aurora.value,snow:light.snow.value,pack:light.pack.value,
      stones:campfire.scene.getObjectByName('Hail · impacts, bounces and melting').visible,
      dew:light.dew.value,evaporation:light.evaporation.value,
      beads:campfire.scene.getObjectByName('Dew · droplets on stems').visible,
      mist:campfire.scene.getObjectByName('Evaporation · ground mist').visible,
      flakes:campfire.scene.getObjectByName('Snowflakes · falling and swirling').visible,
      cover:campfire.scene.getObjectByName('Powder snow · drifts around the fire').visible,
      heat:light.heat.value,storm:light.storm.value,rain:light.rain.value,
      flash:light.flash.value,wind:light.gust.value,flame:fire.light.intensity,key:sun.intensity}
  },{t,exact})
  const peak=STRIKES.reduce((a,b)=>a.power>b.power?a:b).t
  const sunny=await sample(peak+2*DAY),storm=await sample(peak+.02)
  assert.ok(Math.abs((await sample(peak)).hour-sunny.hour)<.001)
  assert.ok(sunny.storm===0&&sunny.rain===0&&sunny.heat===1&&sunny.flame>1)
  assert.ok(storm.wind>.3&&storm.rain>.55&&storm.hail>.9&&storm.flash>.5&&storm.key>(await sample(peak-.4)).key)
  const ember=await sample(31),returning=await sample(36)
  const ice=await sample(35),sunrise=await sample(52),midday=await sample(60)
  assert.ok(ice.moon>.8&&ice.ice===1&&ice.stones&&!ice.flakes)
  assert.ok(sunrise.ice>0&&sunrise.ice<ice.ice&&sunrise.stones)
  assert.ok(midday.ice===0&&midday.pack===0&&!midday.stones&&!midday.cover)
  const shower=await sample(72),aurora=await sample(82),firstLight=await sample(99)
  assert.ok(shower.flakes&&shower.snow>.95&&shower.pack>.2)
  assert.ok(aurora.cover&&aurora.aurora>.9&&aurora.moon>.85&&aurora.heat>.17&&aurora.heat<.38)
  const melt=await sample(107),clear=await sample(129)
  assert.ok(firstLight.pack===1&&melt.pack>0&&melt.pack<1&&melt.heat>firstLight.heat)
  assert.ok(clear.pack===0&&clear.moon>.85&&!clear.cover&&!clear.stones&&clear.aurora===0)
  // Backward seeks can lose the last bit of the trigonometric phase.
  const same=(a,b)=>Object.keys(a).forEach(k=>assert.ok(typeof a[k]==='number'
    ? Math.abs(a[k]-b[k])<1e-9 : a[k]===b[k], 'Rewind mismatch on '+k))
  // The dew precedes the mist and dries first. All three dawns have
  // both effects, including the dawn split across the music loop.
  for(const s of [ice,midday,storm,aurora,clear])
    assert.ok(!s.beads&&!s.mist&&s.dew===0&&s.evaporation===0)
  for(const s of [sunrise,firstLight,await sample(4)])
    assert.ok(s.beads&&s.mist&&s.dew>.95&&s.evaporation>.95)
  const nightEnd=await sample(139),opening=await sample(0),drying=await sample(9)
  assert.ok(nightEnd.beads&&!nightEnd.mist&&nightEnd.dew>.65)
  assert.ok(opening.beads&&opening.mist&&opening.evaporation>0&&opening.evaporation<.5)
  assert.ok(!drying.beads&&drying.mist&&drying.evaporation<.25)
  // Solar quantities repeat. The wind, vapour eddies and fire flicker
  // keep advancing in real seconds instead of restarting their motion.
  const {hour,dew,evaporation,beads,mist}=await sample(DURATION,true)
  same({hour,dew,evaporation,beads,mist},opening)
  same(await sample(52),sunrise)
  // A water bead must share the exact position and wind parameters
  // of a point on a stem, including when the snow bends that stem.
  const anchored=await page.evaluate(()=>{
    const nodes=new Set()
    const key=(a,i)=>[a.position.getX(i),a.position.getY(i),a.position.getZ(i),
      a.flex.getX(i),a.flex.getY(i)].join(',')
    const beads=campfire.scene.getObjectByName('Dew · droplets on stems').geometry.attributes
    const blades=campfire.scene.getObjectByName('Fescue · blades and spikelets').geometry.attributes
    for(let i=0;i<beads.position.count;i++)nodes.add(key(beads,i))
    for(let i=0;i<blades.position.count&&nodes.size;i+=2)nodes.delete(key(blades,i))
    return beads.position.count>0&&nodes.size===0
  })
  assert.ok(anchored,'Dew detached from stems')
  same(await sample(82),aurora)
  assert.ok(ember.heat<.01&&ember.flame<.1&&returning.heat>0&&returning.heat<1)
  assert.ok(returning.heat<.4)
  assert.ok((await sample(142)).heat>.94)
  assert.ok((await sample(143.18)).heat>.999)
  same(await sample(peak+.02),storm)
  assert.ok(await bar.isHidden())
  assert.equal(await page.locator('button,input,select').count(),2)
  await page.mouse.move(650,320)
  await page.mouse.down()
  await page.mouse.move(310,210,{steps:5})
  await page.mouse.up()
  await page.mouse.wheel(0,-195)
  await page.waitForFunction(()=>campfire.view.pan>.15&&campfire.view.zoom<.95)
  assert.ok(await bar.isHidden())
  await press('r')
  await page.waitForFunction(()=>Math.abs(campfire.view.pan)<.001)
  await page.mouse.click(520,305)
  await bar.waitFor({state:'visible'})
  await slider.fill('106.25')
  await press('ArrowLeft')
  assert.ok(Math.abs(await time()-101.25)<.001)
  await press('ArrowRight')
  assert.ok(Math.abs(await time()-106.25)<.001)
  await page.mouse.click(520,305)
  await bar.waitFor({state:'hidden'})
  await sample(DURATION-.13)
  await press('Space')
  await page.waitForFunction(()=>campfire.cycle.light.storyTime.value<2)
  await press('Space')
  const held=await time()
  assert.ok(held>=DURATION)
  await press('Escape')
  await bar.waitFor({state:'hidden'})
  assert.equal(await time(),held)
  // Compare pixels immediately before and after the glass pass. A full
  // screen blur or an accidental clear must not touch the central view.
  const glass=await page.evaluate(()=>{
    const {renderer}=campfire,gl=renderer.getContext()
    const {drawingBufferWidth:w,drawingBufferHeight:h}=gl
    const read=()=>{
      const pixels=new Uint8Array(w*h*4)
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      return new Uint32Array(pixels.buffer)
    }
    const render=renderer.render
    let before,layers
    renderer.render=function(scene,camera){
      if(scene.name.startsWith('Lens · ')){
        layers.push(scene.name)
        before??=read()
      }
      return render.call(this,scene,camera)
    }
    try{
      return [4,19.15,23.68,26.33,99,23.68,72.25,66,79,82,72.25].map(t=>{
        before=null;layers=[]
        campfire.seek(t)
        if(!before)return null
        const after=read()
        let changed=0,center=0
        for(let i=0;i<after.length;i++){
          if(before[i]===after[i])continue
          changed++
          const x=(i%w)/w
          if(x>.47&&x<.565)center++
        }
        return {layers,changed,center,fraction:changed/(w*h)}
      })
    }finally{renderer.render=render}
  })
  assert.equal(glass[0],null)
  assert.equal(glass[4],null)
  assert.equal(glass[9],null)
  for(const sample of glass.slice(1,4)){
    assert.deepEqual(sample.layers,['Lens · water on the glass'])
    assert.ok(sample.fraction>.002&&sample.fraction<.045)
    assert.equal(sample.center,0)
  }
  for(const sample of glass.slice(6,9)){
    assert.deepEqual(sample.layers,['Lens · snow on the glass'])
    assert.ok(sample.changed>60&&sample.fraction<.045)
    assert.equal(sample.center,0)
  }
  assert.ok(glass[6].fraction>.002)
  assert.deepEqual(glass[2],glass[5])
  assert.deepEqual(glass[6],glass[10])
  console.log('Wet glass pixel coverage at 19.15, 23.68 and 26.33 s:',glass.slice(1,4).map(s=>s.fraction))
  console.log('Snow on glass at 72.25, 66 and 79 s:',glass.slice(6,9).map(s=>s.fraction))
  // Render the slopes alone against magenta. A short mesh exposes the
  // background below the skyline on the outside of either full turn.
  for(const width of [1280,1720]){
    await page.setViewportSize({width,height:516})
    await page.waitForFunction(()=>Math.abs(campfire.camera.aspect-innerWidth/innerHeight)<1e-5)
    const coverage=await page.evaluate(()=>{
      const {renderer,valley,camera,sun}=campfire,gl=renderer.getContext()
      const color=renderer.getClearColor(sun.color.clone()),alpha=renderer.getClearAlpha()
      const visible=valley.children.map(o=>o.visible)
      const slopes=valley.children.filter(o=>o.geometry?.attributes.chute)
      const {drawingBufferWidth:w,drawingBufferHeight:h}=gl
      const span=Math.floor(w*.10),height=Math.floor(h*.22)
      const pixels=new Uint8Array(span*height*4)
      const gaps=[]
      try{
        for(const pan of [-.54,.54])for(const lift of [0,.61]){
          campfire.frame(4,undefined,{pan,lift,zoom:1.25})
          const far=camera.clone()
          far.near=3;far.far=35000;far.updateProjectionMatrix()
          valley.children.forEach(o=>o.visible=slopes.includes(o))
          renderer.setClearColor(0xff00ff,1)
          renderer.render(valley,far)
          gl.readPixels(pan>0?0:w-span,Math.floor(h*.35),span,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
          let missing=0
          for(let i=0;i<pixels.length;i+=4)
            if(pixels[i]===255&&pixels[i+1]===0&&pixels[i+2]===255)missing++
          gaps.push(missing)
        }
      }finally{
        renderer.setClearColor(color,alpha)
        valley.children.forEach((o,i)=>o.visible=visible[i])
      }
      return {layers:slopes.length,gaps}
    })
    assert.deepEqual(coverage,{layers:7,gaps:[0,0,0,0]},'Terrain coverage '+width+': '+JSON.stringify(coverage))
  }
  assert.deepEqual(errors,[])
  console.log('Offline scene, three days, dawn mist, dew, lightning, hail, snow, thaw, aurora, embers, recovery, orbit, gestures, keys and loop passed.')
}finally{await browser.close()}

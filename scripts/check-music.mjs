import {launchChrome} from './browser.mjs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {DURATION} from '../src/score.js'

const browser=await launchChrome('--mute-audio','--autoplay-policy=user-gesture-required')
try{
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,offline:true})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',m=>{if(m.type()==='error'||/unavailable/i.test(m.text()))errors.push(m.text())})
  // Listen to the actual Web Audio graph without enabling review mode.
  await page.addInitScript(()=>{
    window.voices=[]
    window.grains=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.loop)voices.push({node:this,offset:args[1]})
      else grains.push(this.buffer)
      return start.apply(this,args)
    }
    const connect=GainNode.prototype.connect
    GainNode.prototype.connect=function(destination,...args){
      if(destination instanceof AudioDestinationNode)window.bus=this
      return connect.call(this,destination,...args)
    }
  })
  await page.goto(pathToFileURL('dist/campfire.html').href)
  await page.waitForSelector('#boot',{state:'detached'})
  const bar=page.locator('#bar'),slider=page.locator('#seek'),toggle=page.locator('#toggle')
  const hint=page.locator('#sound-hint')
  assert.ok(await bar.isHidden())
  assert.equal(await page.evaluate(()=>voices.length),0)
  await hint.waitFor({state:'visible'})
  assert.equal((await hint.innerText()).trim(),'— Tap for sound —')
  assert.ok(await page.evaluate(()=>document.fonts.check('30px "Pinyon Script"')))
  const cue=await hint.boundingBox()
  const beforeTap=Number(await slider.inputValue())
  await page.touchscreen.tap(cue.x+cue.width/2,cue.y+cue.height/2)
  await page.waitForFunction(()=>voices[0]?.node.context.state==='running')
  await hint.waitFor({state:'hidden'})
  assert.ok(await bar.isVisible())
  // The tap that reveals the bar must never seek the track underneath it.
  assert.ok(Math.abs(Number(await slider.inputValue())-beforeTap)<3)
  const track=await page.evaluate(()=>{
    const {buffer,playbackRate}=voices[0].node
    return {duration:buffer.duration/playbackRate.value,channels:buffer.numberOfChannels}
  })
  assert.ok(Math.abs(track.duration-DURATION)<.001&&track.channels===2)
  const bounds=await bar.boundingBox()
  assert.ok(bounds.x>=0&&bounds.x+bounds.width<=375)
  await toggle.tap()
  await page.waitForFunction(()=>document.querySelector('#bar').classList.contains('paused'))
  await slider.fill('112')
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction(()=>document.querySelector('#seek').value==='107')
  // The scrub sound must actually play both channels backwards, starting
  // at the old playhead. Allow a one-frame rounding difference on seek.
  const reverse=await page.evaluate(duration=>{
    const master=voices[0].node.buffer,grain=grains.at(-1)
    if(!grain||grain.duration>=1||grain.numberOfChannels!==2)return false
    const end=Math.floor(112*master.length/duration)
    return [0,1].every(c=>{
      const src=master.getChannelData(c),dst=grain.getChannelData(c)
      return [-1,0,1].some(d=>dst.subarray(0,512).every((v,i)=>v===src[end+d-i]))
    })
  },DURATION)
  assert.ok(reverse)
  await toggle.tap()
  await page.waitForFunction(()=>voices.length===2)
  assert.ok(Math.abs((await page.evaluate(()=>voices[1].offset))-107)<.02)
  const box=await slider.boundingBox()
  await page.mouse.move(box.x+.75*box.width,box.y+box.height/2)
  await page.mouse.down()
  await page.mouse.move(box.x+.3*box.width,box.y+box.height/2,{steps:8})
  await page.mouse.up()
  await page.waitForFunction(()=>voices.length>=3)
  assert.ok(await page.evaluate(()=>voices.length===3&&grains.length>1&&Math.abs(voices[2].offset-43)<3))
  await page.keyboard.press('m')
  await page.waitForFunction(()=>bus.gain.value<.001)
  await page.keyboard.press('m')
  await page.waitForFunction(()=>bus.gain.value>.99)
  await bar.waitFor({state:'hidden',timeout:8500})
  assert.ok(await hint.isHidden())
  assert.deepEqual(errors,[])
  console.log('Touch unlock, stereo clock, pause, reversed PCM, scrub resume, mute and auto-hide passed.')
}finally{await browser.close()}

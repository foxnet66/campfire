import {execFileSync} from 'node:child_process'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {launchChrome} from './browser.mjs'

// Local hour controls sunlight. Choose story seconds independently so the
// three-day score becomes one day, with a thaw at dawn and snow at night.
const shots=[
  [0,82], [3,88], [5,94], [5.75,97], [6.25,99], [7,103],
  [8.5,107], [11,111], [13,113], [15,14], [15.5,18.2], [16,23.68],
  [17,116], [17.75,117], [18.25,120], [18.75,123], [20,127],
  [21,72.25], [22,78], [23,80]
]
const work='.dream-loop/heic'
const viewport={width:2880,height:1800}
await mkdir(work,{recursive:true})
await mkdir('release',{recursive:true})
const browser=await launchChrome()
try{
  const page=await browser.newPage({viewport,offline:true})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  await page.goto(pathToFileURL('dist/campfire.html').href+'?review&t=0&scale=1')
  await page.waitForFunction(()=>window.campfire?.frames>=2)
  await page.evaluate(()=>campfire.renderer.setAnimationLoop(null))
  for(const [i,[hour,seconds]] of shots.entries()){
    const png=await page.evaluate(([hour,seconds])=>{
      campfire.seek(seconds,hour)
      return campfire.renderer.domElement.toDataURL('image/png').split(',')[1]
    },[hour,seconds])
    if(errors.length)throw Error(errors.join('\n'))
    await writeFile(`${work}/${i}.png`,Buffer.from(png,'base64'))
    console.log(`Rendered ${i+1}/${shots.length} • ${hour} h`)
  }
}finally{await browser.close()}

const schedule={
  ap:{l:shots.findIndex(([h])=>h===17.75),d:0},
  ti:shots.map(([hour],i)=>({i,t:hour/24}))
}
await writeFile(`${work}/schedule.json`,JSON.stringify(schedule))
execFileSync('swift',['macos/make-heic.swift',work,'release/Campfire.heic'],{stdio:'inherit'})

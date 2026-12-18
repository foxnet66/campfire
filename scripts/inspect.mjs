import {launchChrome} from './browser.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir} from 'node:fs/promises'
import {createServer} from 'vite'
const dir='.dream-loop'
await mkdir(dir,{recursive:true})
const web=process.env.OFFLINE?null:await createServer({server:{hmr:false,host:'127.0.0.1',port:0},logLevel:'error'})
await web?.listen()
const browser=await launchChrome('--disable-background-timer-throttling','--disable-renderer-backgrounding')
try{
  const args=process.argv.slice(2)
  const page=await browser.newPage({viewport:{width:parseInt(process.env.W||1672),height:parseInt(process.env.H||941)}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)})
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text());if(['warning','error'].includes(e.type()))console.log(e.text().slice(-1100))})
  const url=(process.env.OFFLINE?pathToFileURL('dist/campfire.html').href:web.resolvedUrls.local[0])+'?t=2.24&scale=1&review&'+(process.env.OPTIONS||'')
  await page.goto(url)
  await page.waitForFunction(()=>window.campfire&&window.campfire.frames>=4,null,{timeout:15000})
  await page.waitForSelector('#boot',{state:'detached'})
  console.log(await page.evaluate(()=>{const b=window.campfire,gl=b.renderer.getContext();return [gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL??gl.RENDERER), b.renderer.info.memory, b.forest.count, b.valley.children.map(x=>x.name)]}))
  if(process.env.PATCH)await page.evaluate(process.env.PATCH)
  for(const stamp of args.length?args:['2.24']){
    await page.evaluate(t=>{
      const b=window.campfire
      if(t.startsWith('h')){b.seek(.62,Number(t.slice(1)))}
      else b.seek(Number(t))
    },stamp)
    await page.screenshot({path:dir+'/'+(process.env.NAME||'shot')+'-'+stamp+'.png'})
  }
  if(process.env.PERF){
    console.log(await page.evaluate(async()=>{
      let now=performance.now(),d=[]
      window.campfire.play()
      for(let i=0;i<130;i++){
        await new Promise(requestAnimationFrame)
        const t=performance.now()
        if(i>9)d.push(t-now)
        now=t
      }
      d.sort((a,b)=>a-b)
      return {fps:120000/d.reduce((s,n)=>s+n,0),median:d[60],p95:d[114]}
    }))
  }
  if(errors.length)throw Error('Errors while capturing frames')
} finally {await browser.close();await web?.close()}

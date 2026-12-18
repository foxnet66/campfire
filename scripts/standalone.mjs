import {readFile,writeFile,readdir} from 'node:fs/promises'
import path from 'node:path'

const html=await readFile('dist/index.html','utf8')
const module=html.match(/<script type="module"[^>]*src="(.+?\.js)"><\/script>/)
if(!module)throw Error('Vite entry module not found')
const js=await readFile(path.join('dist',module[1]),'utf8')
const textures={}
for(const key of await readdir('dist/textures',{recursive:true})){
  if(!/\.(webp|png)$/.test(key))continue
  const bytes=await readFile(path.join('dist/textures',key))
  textures[key.replaceAll('\\','/')] = 'data:image/'+key.split('.').pop()+';base64,'+bytes.toString('base64')
}
const bundle=html.replace(module[0],()=>'<script type="module">\nwindow.campfireTextures='+
  JSON.stringify(textures)+';\n'+js.replaceAll(/<\/script/gi,'<\\/script')+'\n</script>')
await writeFile('dist/campfire.html',bundle)
console.log('Standalone build • dist/campfire.html • '+(bundle.length/1048576).toFixed(1)+' MiB')

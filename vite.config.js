import {readFileSync} from 'node:fs'
import {defineConfig} from 'vite'

export default defineConfig({
  base:'./',
  build:{rollupOptions:{output:{
    inlineDynamicImports:true,
    banner:['node_modules/three/LICENSE','src/fonts/OFL.txt']
      .map(file=>'/*!\n'+readFileSync(file,'utf8')+'*/').join('\n')
  }}}
})

import {readFileSync} from 'node:fs'
import {defineConfig} from 'vite'

export default defineConfig({
  base:'./',
  build:{rollupOptions:{output:{
    inlineDynamicImports:true,
    banner:'/*!\n'+readFileSync('node_modules/three/LICENSE','utf8')+'*/'
  }}}
})

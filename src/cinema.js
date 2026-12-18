import * as T from 'three'
import {winterLUT} from './winter-grade.js'
import {wetLens} from './lens.js'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'

export function cinema(renderer,msaa,light,weather) {
  const far=new T.PerspectiveCamera()
  const hdr=renderer.extensions.has('EXT_color_buffer_float')
  const target=(samples=0)=>new T.WebGLRenderTarget(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType,samples,depthBuffer:samples>0})
  const main=target(hdr?msaa:0);main.depthBuffer=true
  const glow=[target(),target(),target(),target()]
  const lens=wetLens(renderer,main,glow[1],light)
  const pass=(fragmentShader,uniforms)=>new FullScreenQuad(new T.ShaderMaterial({
    depthTest:false,depthWrite:false,uniforms,fragmentShader,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'
  }))
  const down=pass(`
    varying vec2 v;
    uniform vec2 pitch;
    uniform sampler2D tex;
    uniform bool bright;
    void main(){
      vec2 d=pitch;
      vec3 c=texture2D(tex,v).rgb*.25;
      c+=.125*(texture2D(tex,v+d).rgb+texture2D(tex,v-d).rgb+
         texture2D(tex,v+vec2(d.x,-d.y)).rgb+texture2D(tex,v+vec2(-d.x,d.y)).rgb);
      c+=.0625*(texture2D(tex,v+vec2(1.8*d.x,0.)).rgb+texture2D(tex,v-vec2(1.8*d.x,0.)).rgb+
        texture2D(tex,v+vec2(0.,1.8*d.y)).rgb+texture2D(tex,v-vec2(0.,1.8*d.y)).rgb);
      if(bright)c=min(c,vec3(7.))*smoothstep(.85,2.4,max(c.r,max(c.g,c.b)));
      gl_FragColor=vec4(c,1.);
    }`,{tex:{value:null},pitch:{value:new T.Vector2()},bright:{value:true}})
  const compose=pass(`
    varying vec2 v;
    uniform sampler2D tex,l0,l1,l2,l3;
    uniform float strength,moonPower,seconds,heat,gust;
    uniform highp sampler3D humidity,alpine;
    uniform float winter,pack,daylight;
    uniform vec3 flame;
    uniform vec2 pitch;
    void main(){
      // Project the hot plume above the wood. Wind bends the thin
      // refracting layer and the turbulent detail climbs, in metres.
      vec2 uv=v;
      if(heat>.002){
        vec2 p=(v-flame.xy)/pitch*flame.z;
        if(abs(p.x)<.54 && p.y>0. && p.y<.85){
          float t=seconds;
          vec3 q=vec3(.71*p.x-.12*p.y,.48*p.y-.38*t,.046*t);
          vec3 eddy=texture(humidity,q).gbr-.5;
          float y=p.y;
          float x=p.x-(.19+gust*.85)*y-.34*eddy.x*y;
          float power=exp(-19.*x*x)*(1.-smoothstep(.24,.83,y))*smoothstep(.0,.27,y);
          vec2 ripple=texture(humidity,q*2.7+.13*eddy).ab-.5;
          uv+=pitch*power*heat*(eddy.zy+.53*ripple)*(.0092/flame.z);
        }
      }
      vec3 c=texture2D(tex,uv).rgb;
      vec3 halo=.25*texture2D(l0,v).rgb+.26*texture2D(l1,v).rgb+.27*texture2D(l2,v).rgb+.36*texture2D(l3,v).rgb;
      vec2 h=v-.5;
      // The broadest level mimics the small amount of forward scattering
      // in a damp lens. Preserve both the orange core and dark foreground.
      vec3 glare=texture2D(l3,v).rgb;
      float wing=moonPower*(.093+.027*dot(h,h));
      vec3 hdr=c+strength*halo+glare*wing;
      gl_FragColor=vec4(hdr*(1.-(.38+.24*moonPower)*dot(h,h)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      float grade=max(.96*winter,pack*mix(.32,.56,daylight));
      if(grade>.001){
        vec3 rgb=gl_FragColor.rgb;
        vec3 tint=texture(alpine,(clamp(rgb,0.,1.)*24.+.5)/25.).rgb;
        gl_FragColor.rgb=mix(rgb,tint,grade);
      }
      // Dither only the very bottom of the display curve, after conversion.
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      float low=1.-smoothstep(.03,.46,max(gl_FragColor.r,gl_FragColor.b));
      gl_FragColor.rgb+=moonPower*low*(vec3(.012,.017,.024)+.008*grain);
    }`,{tex:{value:main.texture},moonPower:light.moonPower,
        humidity:{value:weather},alpine:{value:winterLUT()},winter:light.winter,pack:light.pack,daylight:light.daylight,flame:{value:new T.Vector3()},pitch:{value:new T.Vector2()},
        heat:light.heat,gust:light.gust,seconds:{value:0},strength:{value:.095},...Object.fromEntries(glow.map((t,i)=>['l'+i,{value:t.texture}]))})
  return {
    size(w,h){main.setSize(w,h);glow.forEach((g,i)=>g.setSize(max1(w>>(2+i)),max1(h>>(2+i))))},
    draw(scene,camera,valley,seconds){
      const params=compose.material.uniforms
      const origin=params.flame.value.set(0,.37,0).applyMatrix4(camera.matrixWorldInverse)
      const pixelSize=-2*origin.z/(main.height*camera.projectionMatrix.elements[5])
      origin.applyMatrix4(camera.projectionMatrix)
      origin.set(.5+.5*origin.x,.5+.5*origin.y,pixelSize)
      params.pitch.value.set(1/main.width,1/main.height)
      params.seconds.value=seconds
      far.copy(camera)
      far.near=3;far.far=35000;far.updateProjectionMatrix()
      renderer.setRenderTarget(main)
      renderer.autoClear=false
      renderer.clear()
      renderer.render(valley,far)
      renderer.clearDepth()
      renderer.render(scene,camera)
      renderer.autoClear=true
      const u=down.material.uniforms
      let src=main
      for(const dst of glow){
        u.tex.value=src.texture;u.bright.value=src===main
        u.pitch.value.set(1.05/src.width,1.05/src.height)
        renderer.setRenderTarget(dst);down.render(renderer);src=dst
      }
      renderer.setRenderTarget(null);compose.render(renderer)
      lens()
    }
  }
}
function max1(x){return Math.max(x,1)}

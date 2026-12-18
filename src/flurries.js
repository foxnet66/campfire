import * as T from 'three'

// Slow, tumbling flakes at the hearth, fine spindrift across the valley.
// Each size class has a different fall speed, gust response and defocus.
export function flurries(scene,light,desktop){
  let seed=81284
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const count=desktop?21400:13900
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
  geo.setIndex([0,1,2,2,1,3])
  for(const name of ['origin','crystal']){
    geo.setAttribute(name,new T.InstancedBufferAttribute(Float32Array.from({length:count*4},rand),4))
  }
  const material=new T.ShaderMaterial({
    uniforms:{...light,pixels:{value:900}},depthWrite:false,transparent:true,
    vertexShader:`
      attribute vec4 origin,crystal;
      uniform float storyTime,cloudTime,snow,hail,daylight,dusk,flash,moonPower,heat,pixels;
      varying vec4 tint;
      varying vec2 uv0;
      varying vec3 optics;
      void main(){
        gl_Position=vec4(3.,3.,3.,1.);
        bool sleet=hail>.0001;
        float rate=sleet?hail:snow;
        float mask=1.-smoothstep(rate-.04,rate+.07,origin.w);
        if(mask<.001||(sleet&&crystal.w>.42))return;
        float t=storyTime;
        float z=2.98-37.*pow(crystal.x,2.4);
        float span=8.-1.98*z;
        float column=5.1-.55*z;
        float theta=6.283*crystal.y+(.83+1.3*crystal.z)*t;
        float width=crystal.z*crystal.z;
        float speed=sleet?12.4+3.1*crystal.z:.65+1.05*crystal.z;
        float turb=sin(theta+.9*sin(t*.718+.32*z));
        float eddy=.41*sin(1.35*theta-.37*z)+.27*sin(t*1.52+.58*z);
        float drift=sleet?(3.44+1.6*origin.z)*t:(.27+.14*crystal.z)*cloudTime+.19*sin(.85*t+.42*z);
        float phase=fract(origin.y-speed*t/column);
        float y=.15+column*(phase-.51);
        float x=span*(fract(origin.x+(drift+turb*(sleet?.09:.38)+eddy*.44)/span)-.5);
        vec3 p=vec3(x,y,z);
        if(!sleet){
          p.z+=.34*cos(theta+eddy);
          p.y+=.088*eddy;
        }
        vec4 eye=viewMatrix*vec4(p,1.);
        float d=-eye.z;
        if(d<=.19||abs(eye.x)>2.*d||abs(eye.y)>d)return;
        float focus=1.-smoothstep(.32,1.98,d);
        float af=(1.-smoothstep(.34,.50,abs(phase-.5)))*smoothstep(.19,.62,d);
        if(sleet)af*=smoothstep(3.,6.,d);
        if(af<.003)return;
        float flutter=.65+.35*sin(theta*3.1+crystal.w*8.);
        float size=sleet?.0035+.009*width:(.0036+.0083*width)*(.6+.58*flutter);
        vec3 velocity=mat3(viewMatrix)*vec3(sleet?3.44+1.6*origin.z:.64+.44*cos(theta)+.25*eddy,
                           -speed,-.48*turb);
        vec2 screen=velocity.xy+eye.xy*(velocity.z/d);
        vec2 axis=normalize(screen+vec2(.0001));
        vec2 across=vec2(axis.y,-axis.x);
        float pixel=d*2./(pixels*projectionMatrix[1][1]);
        float radius=size+pixel*1.08+focus*.013;
        float shutter=(sleet?.00145+.0016*origin.z:.0045)*length(screen);
        eye.xy+=radius*across*position.x+(radius+shutter)*axis*position.y;
        gl_Position=projectionMatrix*eye;
        vec3 toFire=p-vec3(.0,.31,.0);
        float fire=heat*heat/(.17+dot(toFire,toFire));
        float sky=.166+.39*daylight+.22*dusk+.095*moonPower+1.35*flash;
        vec3 hue=vec3(.69,.82,1.)*sky+vec3(1.,.35,.055)*fire;
        float visibility=clamp(size/radius,.22,1.)*(1.-.75*focus);
        float density=(.28+.67*origin.z)*(.67+.33*flutter)*(.61+.39*rate);
        density*=sleet?.235:1.13;
        tint=vec4(hue,mask*visibility*density*af*smoothstep(.0,.08,rate));
        optics=vec3(1.+shutter/radius,theta,focus);
        uv0=position.xy;
      }`,
    fragmentShader:`
      varying vec4 tint;
      varying vec2 uv0;
      varying vec3 optics;
      void main(){
        float tip=max(0.,1.-(1.-abs(uv0.y))*optics.x);
        vec2 p=vec2(uv0.x,tip);
        float shape=dot(p,p);
        float edge=1.-smoothstep(.34,1.,shape);
        float roll=.84+.16*sin(uv0.x*7.+optics.y)*sin(uv0.y*6.-optics.y);
        float cover=(1.-smoothstep(.41,1.,abs(uv0.y))*.68)*edge*exp(-mix(2.42,1.1,optics.z)*shape)*roll;
        gl_FragColor=vec4(tint.rgb,tint.a*cover);
      }`
  })
  const mesh=new T.Mesh(geo,material)
  mesh.name='Snowflakes · falling and swirling'
  mesh.renderOrder=39
  mesh.frustumCulled=false
  scene.add(mesh)
  return (state,h)=>{
    mesh.visible=state.snow>.001||state.hail>.001
    material.uniforms.pixels.value=h
  }
}

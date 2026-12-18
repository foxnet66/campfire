import {n,crease,clamp} from './noise.js'
import {carveValley} from './river.js'
import * as T from 'three'
import {shafts} from './atmosphere.js'
import {aerial} from './air.js'

// Profiles surveyed on the 1672px layout. The horizontal axis is a bearing.
// Elevations are reconstructed in metres, then perturbed in all three axes.
const snowline=[
 [-1760,61],[-1210,133],[-720,34],[-490,64],[-330,133],[-120,142],
 [35,195],[218,214],[284,204],[308,210],[412,188],[470,192],[524,177],
 [544,182],[622,163],[653,167],[695,146],[715,149],[778,126],[805,147],
 [833,154],[873,148],[902,127],[942,147],[984,149],[1021,141],[1040,151],
 [1070,141],[1140,101],[1160,111],[1181,108],[1215,123],[1250,107],
 [1303,66],[1339,55],[1370,38],[1392,58],[1412,68],[1431,64],[1466,82],
 [1510,87],[1564,57],[1585,70],[1640,36],[1668,31],[1703,57],[1737,39],
 [1753,41],[1802,14],[1871,42],[1920,112],[2056,63],[2130,76],[2190,27],
 [2280,89],[2470,32],[2810,120],[3400,80]
]
const ramparts=[
 [-1750,105],[-850,160],[-400,141],[-66,218],[180,244],[343,256],
 [446,210],[502,190],[559,216],[625,183],[654,192],[713,167],[770,203],
 [806,196],[848,166],[881,157],[909,148],[938,184],[976,189],[1001,202],
 [1080,171],[1143,162],[1192,137],[1240,131],[1261,111],[1306,139],
 [1337,175],[1376,194],[1424,186],[1460,162],[1514,115],[1542,111],
 [1597,70],[1621,90],[1655,69],[1710,57],[1803,113],[1980,140],[2032,108],
 [2080,122],[2160,89],[2240,109],[2460,54],[2590,106],[3470,44]
]
const foothills=[
 [[-1800,136],[-970,250],[-380,268],[70,415],[160,431],[265,426],[390,456],[595,531],[735,548],[907,637],[1010,552],[1110,532],[1220,470],[1390,413],[1630,402],[1810,331],[2150,196],[3200,192]],
 [[-1800,81],[-680,183],[-252,257],[97,295],[192,305],[326,324],[431,355],[511,346],[575,387],[681,410],[755,465],[853,483],[986,515],[1080,463],[1220,406],[1360,362],[1480,330],[1540,306],[1700,290],[1830,251],[2480,183],[3300,147]],
 [[-1800,132],[-360,80],[-50,251],[82,269],[206,283],[238,277],[322,302],[401,316],[536,369],[656,418],[790,565],[896,550],[1001,443],[1067,390],[1124,407],[1188,368],[1287,322],[1326,331],[1487,260],[1591,247],[1830,186],[2110,137],[3300,233]],
 [[-1800,132],[-416,101],[-104,169],[5,193],[120,232],[201,236],[279,249],[327,238],[384,286],[452,295],[504,323],[576,310],[644,361],[709,402],[817,493],[862,572],[934,539],[1043,412],[1140,344],[1170,319],[1201,327],[1265,283],[1340,293],[1410,224],[1490,234],[1688,195],[1783,188],[2092,104],[2350,206],[3300,125]]
]
const distances=[[260,470],[560,900],[1040,1550],[1700,2500]]
const lerp=(a,b,t)=>a+(b-a)*t
function profile(points,x){
  let j=1
  while(j<points.length-1 && points[j][0]<x)j++
  const [a,b]=points[j-1],[c,d]=points[j]
  return lerp(b,d,clamp((x-a)/(c-a)))
}
// Catchments along the main ridgelines, with individual snow benches. Each
// cirque has a steep headwall, gently sloping floor and a rock lip at exit.
// Bearing, half-width, shelf altitude, downstream pitch, lateral fall.
const cirques={
  7:[[751,95,206,.24,.14],[1002,116,132,.15,.13],[1156,115,365,.18,.21],
    [1358,126,719,.195,.24],[1500,126,508,.27,.11],[1755,140,807,.16,.17]],
  5:[[675,71,-38,.17,.1],[944,106,38,.22,.11],[1157,94,105,.24,.27],
    [1288,84,166,.31,.16],[1457,114,49,.16,.19],[1648,89,335,.31,.27]],
  11:[[1030,94,-311,.46,.17],[1211,67,13,.4,.18],[1372,98,-118,.22,.19],[1558,94,53,.28,.31]]
}
// Avalanche paths. The tributaries converge before opening into a fan.
// Each spill deposits finer scree on either side of the main rock channel.
const couloirs=[
  [1027,.205,51,220],[1147,.174,48,380],[1188,.115,33,295],
  [1249,.094,36,350],[1291,-.05,-39,300],[1418,.167,72,255],
  [1483,.138,46,330],[1544,.151,65,406],[1609,.073,56,368]
]
function drainage(x,s,phase){
  if(x<775||x>1820||s>1400)return 0
  let incision=0
  for(const [centre,tilt,branch,join] of couloirs){
    const t=s/join
    const u=x-centre+s*tilt+phase
    if(Math.abs(u)>108)continue
    const feeder=u-(1-t)*branch
    const distance=Math.min(Math.abs(u), t<1 ? Math.abs(feeder)*1.52:1e4)
    const flow=clamp(s/128)*clamp((1320-s)/574)
    const fan=clamp((s-join+121)/212)
    const span=9+t*2+fan*41
    const groove=clamp(1-distance/span)
    const flank=clamp(1-Math.abs(distance-19)/19)
    incision+=flow*(Math.pow(groove,1.52)*(.9+.13*t-fan*1.89)-flank*.16)
  }
  return incision
}

const glaciers={
  7:[[1345,78,459,219],[1502,85,480,215],[802,74,427,219]],
  5:[[1144,95,398,190],[1475,74,398,187]],
  11:[[1424,59,279,113]]
}
// The surveyed valley covers tan(yaw) = ±1.8. Beyond each end turn
// the same mesh around the camp rather than stretching its last face.
// The outermost rays on a wide screen can point almost sideways.
const halfSpan=1.8
const startAngle=Math.atan(halfSpan)
const arc=Math.PI*2/3-startAngle
const rate=1+halfSpan*halfSpan
function flankOffset(u){
  // Dense at the join and at phone landscape angles, coarse behind us.
  return arc*rate*u*(.19+.81*u*u)
}

// Indices are ordered by column. Trim whole strips outside the view in
// one draw call. Recompute for the light camera so a hidden peak can
// still cast a shadow. Neighbouring strips share their boundary column.
function trimSlopes(mesh,columns,rows){
  const {geometry}=mesh,position=geometry.attributes.position
  const span=32,step=6*(rows-1),boxes=[]
  const vertex=new T.Vector3(),clip=new T.Matrix4(),frustum=new T.Frustum()
  for(let start=0;start<columns;start+=span){
    const box=new T.Box3()
    const end=Math.min(columns,start+span)
    for(let j=0;j<rows;j++)for(let i=start;i<=end;i++){
      box.expandByPoint(vertex.fromBufferAttribute(position,j*(columns+1)+i))
    }
    boxes.push(box)
  }
  mesh.onBeforeRender=(_renderer,_scene,camera)=>{
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(clip.multiply(mesh.matrixWorld))
    let first=0,last=boxes.length
    while(first<last&&!frustum.intersectsBox(boxes[first]))first++
    while(last>first&&!frustum.intersectsBox(boxes[last-1]))last--
    const begin=Math.min(first*span,columns)
    geometry.setDrawRange(begin*step,(Math.min(last*span,columns)-begin)*step)
  }
}

function slope(scene,material,name,points,near,far,id,nx,ny,high){
  const extra=Math.ceil(nx*.107),columns=nx+2*extra
  const stride=columns+1,rows=ny+1+Math.round(.13*ny)
  const pos=new Float32Array(3*stride*rows),shade=new Float32Array(2*stride*rows)
  const tri=new Uint32Array(6*columns*(rows-1))
  const runoff=new Float32Array(stride*rows),firn=new Float32Array(stride*rows)
  let t=0
  for(let i=0;i<=columns;i++){
    const u=(i-extra)/nx
    const side=u<0?-1:1
    const outside=Math.max(0,extra-i,i-extra-nx)
    const offset=flankOffset(outside/extra)
    const bearing=outside?side*(halfSpan+offset):(u-.5)*3.6
    const angle=startAngle+offset/rate
    // Match position and tangent of the old planar grid at the join.
    // Limit growth so the highest peaks stay inside the far clip plane.
    const radius=Math.sqrt(rate)*(1+halfSpan/rate*offset/(1+4*offset))
    const arcX=side*radius*Math.sin(angle),arcZ=radius*Math.cos(angle)
    const x0=836+1375*bearing
    let key=(191-profile(points,x0))/1405
    if(outside){
      // Separate saddles, wooded spurs and angular snow ridges on
      // either side. Preserve the measured silhouette where they meet.
      const shoulder=bearing*1.72+id*13.53
      const fold=.061*n(shoulder,21)+.058*crease(shoulder*2.7,id+.7)
      const crest=high?.087+.026*(high-1):-.026+.024*id
      const rise=T.MathUtils.smoothstep(offset,0,.49)
      key=lerp(key,crest+fold,rise)
    }
    const b=bearing*far/1000+id*57
    const ridge=far*(1+.051*n(b*1.6,id)+.07*n(b*.8,14))
    for(let j=0;j<rows;j++){
      const v=j/ny
      const k=i+j*stride
      const fall=Math.abs(1-v)
      const depth=lerp(near,ridge,v)
      let x=bearing*depth,z=-depth,y
      if(high){
        // Fold the stratified face into gullies converging on the cirques.
        const s=(far-near)*fall
        const w=x/490+7*id+(s/490)*(-.25+.23*n(b*.55,9))
        const f=s/765
        const drift=n(w*.83,f+19)
        const r=w+.13*drift+.063*n(w*4.3,f)
        const spur=crease(r,f)
        const edge=crease(r*4.6,f*1.5+13)
        const range=high===2?1:.82
        const height=key*ridge
        const bench=range*(n(r*.55,f)*.21+.89)
        const teeth=(spur*181+edge*74)*range
        y=height-s*bench+teeth*(.53+.88*clamp(s/390))
        const warp=9*drift+10*n(r*1.83,f+39)
        for(const [keyX,span,alt,pitch,roll] of cirques[id]){
          const side=(x0-keyX+.061*s+warp)/span
          if(Math.abs(side)>1) continue
          const amount=clamp(1.27-side*side*1.41)*clamp((s-88)/238)*clamp((1780-s)/664)
          const shelf=alt-s*pitch+roll*(x0-keyX)*far/1375+side*side*83
          const lip=clamp((s-763)/410)
          const eroded=shelf+teeth*(.12+lip*.62)+drift*39-102*lip
          const saddle=Math.min(height-s*.19+teeth*.39,eroded)
          y=lerp(y,saddle,amount)
        }
        const seam=crease(x/114-s/191,s/550+id*34)
        const striae=crease(x/73-s/134,s/342)
        y+=27*n(r*4+f,f*7)+11*n(r*22,f*19)+11*n(2*r+f*7,f*12)
        y+=(seam*59+striae*37)*clamp(s/190)*(high===2?.62:1.)
        if(id===11 || id===5){
          const width=id===11?1.:1.6
          const chute=drainage(x0,s/width,6*n(x0/36,s/82)+2.4*n(x0/13,s/27)+4*drift)
          const channel=clamp(chute)
          const fan=clamp(-chute*1.82)
          const rubble=crease(x/46-s/92,s/61)
          y+=(-56*channel+23*fan+13*rubble)*width
          z+=(48*channel-31*fan-7*rubble)*width
          runoff[k]=channel-fan
          // Snow collects in shallow, wind-sheltered depressions.
          const gaps=n(x/502+id,s/470)
          y+=clamp(s/163)*clamp((973-s)/292)*(gaps*32+edge*42)
        }
        // Fill protected cirque floors with a wind-scoured layer of firn.
        // Its toe breaks into the actual drainage network lower on the face.
        for(const [cx,span,dist,width] of glaciers[id]){
          const u=(x0-cx+warp*.74+.037*(s-dist))/span
          if(Math.abs(u)>1.15)continue
          const t=(s-dist+54*u+70*drift)/width
          const shutter=1.-u*u-t*t+.42*spur+.11*n(x/112,s/37)
          const load=clamp(2.2*shutter)
          if(!load)continue
          const volume=(13+17*clamp(1.-t))*load
          firn[k]=load
          y+=volume
          z+=volume*.59
        }
        z+=clamp(fall*5)*(.56*teeth+63*drift)
      }else{
        const scale=far*.21
        const w=x/scale+id*64,f=z/scale
        const grooved=crease(w+.49*f,f*.35)
        const strata=n(w,f)*.019+n(w*2.4,f*1.7)*.006+n(w*6,f*5)*.003
        const ravine=n(w*2.7+.51*f,id)*.015+n(w*1.43-.45*f,id+20)*.012
        const fingers=grooved*.021+strata*(.44+fall)+ravine*.86+n(w*11.3,f)*.0038+n(w*19.7,f)*.0027
        y=key*ridge-fall*(far-near)*(.72+.23*n(w,f))+far*fingers
        z+=far*(.04*grooved+.034*n(w*3,f))*clamp(4*fall)
      }
      if(outside){
        x=arcX*depth
        z+=(1-arcZ)*depth
      }
      // Keep the near slope descending behind the ledge, including at
      // maximum camera lift where the floor of a side valley is visible.
      if(id===0&&v<.35)
        y-=far*1.6*T.MathUtils.smoothstep(Math.abs(bearing),1.25,1.77)*(1-v/.35)**2
      pos[3*k]=x;pos[3*k+1]=y;pos[3*k+2]=z
      if(i<columns && j<rows-1){
        tri[t++]=k;tri[t++]=k+1;tri[t++]=k+stride
        tri[t++]=k+1;tri[t++]=k+stride+1;tri[t++]=k+stride
      }
    }
  }
  // Horizon tracing, grazing light from the west. Compute once at sunrise.
  for(let j=0;j<rows;j++)for(let d=0;d<2;d++){
    let horizon=-1e6
    for(let i=0;i<=columns;i++){
      const k=(d?columns-i:i)+j*stride
      const y=pos[3*k+1]
      if(i)horizon-=.148*Math.abs(pos[3*k]-pos[3*k+(d?3:-3)])
      horizon=Math.max(horizon,y)
      shade[k*2+d]=horizon-y
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(pos,3))
  geo.setAttribute('insolation',new T.BufferAttribute(shade,2))
  geo.setAttribute('firn',new T.BufferAttribute(firn,1))
  geo.setAttribute('chute',new T.BufferAttribute(runoff,1))
  geo.setIndex(new T.BufferAttribute(tri,1))
  geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,material)
  trimSlopes(mesh,columns,rows)
  mesh.layers.enable(1)
  mesh.name=name
  scene.add(mesh)
  // Barycentric evaluation on the actual triangle so the trees sit on rock.
  function sample(s,v){
    const f=clamp(v)*ny
    const i=Math.min(columns-1,Math.floor(s)),j=Math.floor(f)
    const a=s-i,b=f-j,l=(i+j*stride)*3
    const p=l+3,q=l+stride*3,h=q+3
    const value=c=>a+b<=1 ? pos[l+c]*(1-a-b)+pos[p+c]*a+pos[q+c]*b
      : pos[h+c]*(a+b-1)+pos[p+c]*(1-b)+pos[q+c]*(1-a)
    return [value(0),value(1),value(2)]
  }
  return {near,far,
    point:(u,v)=>sample(extra+clamp(u)*nx,v),
    flank:(side,u,v)=>sample(side<0?extra*(1-u):extra+nx+extra*u,v)
  }
}

export async function makeMountains(scene,light){
  const cliff=await new T.TextureLoader().loadAsync(import.meta.env.BASE_URL+'textures/cliff.webp')
  cliff.wrapS=cliff.wrapT=T.RepeatWrapping
  const rock=new T.ShaderMaterial({
    defaultAttributeValues:{chute:[0],firn:[0]},side:T.DoubleSide,uniforms:{...light,cliff:{value:cliff}},vertexShader:`
    attribute vec2 insolation;
    attribute float chute;
    attribute float firn;
    varying vec2 visibility;
    varying float wash,deposit;
    varying vec3 wp,N;
    void main(){
      deposit=firn;wash=chute;visibility=insolation;wp=position;N=normal;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`
    varying vec3 wp,N;
    varying vec2 visibility;
    varying float wash,deposit;
    uniform sampler2D cliff;
    ${aerial}
    ${shafts}
    void main(){
      vec3 p=wp;
      vec3 ng=normalize(N);
      vec3 flatN=normalize(cross(dFdx(p),dFdy(p)));
      vec3 norm=normalize(mix(ng,flatN,.20));
      vec3 q=p+vec3(-.25*p.y,.18*p.x-.23*p.z,.14*p.x);
      vec3 weight=ng*ng;
      float grain=texture2D(cliff,q.xy*.0024).g*weight.z+
                  texture2D(cliff,q.yz*.0023).g*weight.x+
                  texture2D(cliff,q.xz*.0033).g*weight.y;
      float scree=texture2D(cliff,vec2(p.x-.49*p.z,p.y+.61*p.x)*.011).r;
      float line=clamp((grain-.35)*1.58+(scree-.49)*1.11,-.61,.64);
      float layers=texture2D(cliff,vec2(p.x-.51*p.y,p.y-.26*p.x+.17*p.z)*vec2(.001,.0035)).g;
      float fault=smoothstep(.37,.58,layers);
      float alpine=smoothstep(2560.,3560.,max(-p.z,abs(p.x)/1.8));
      float open=smoothstep(-269.,246.,p.y+line*126.)*alpine;
      float basin=smoothstep(.54,.87,ng.y+.13*layers);
      float ice=smoothstep(.78,.89,norm.y+line*.094+.207*open+.081*fault+.075*basin)*open;
      // Foliation of the rock and fine snow-filled runnels are independent
      // of the coarse mesh, sampled in two intersecting fault directions.
      vec2 uv=vec2(p.x-.62*p.y+.21*p.z,p.y+.13*p.x);
      float vein=texture2D(cliff,uv*vec2(.0043,.0011)+grain*.025).g;
      float fissure=texture2D(cliff,vec2(p.x-.82*p.y,p.y+.18*p.x-.21*p.z)*vec2(.011,.0017)).r;
      float fracture=(vein-.34)*1.42+(fissure-.49)*1.25;
      float canyon=clamp(wash,0.,1.),fan=clamp(-wash,0.,1.);
      float exposed=smoothstep(-383.,-4.,p.y+line*160.)*alpine;
      float snowPatch=smoothstep(.57,.74,canyon+.49*basin+.33*fracture);
      ice=max(ice,exposed*(.52+.48*open)*snowPatch);
      float snowfall=smoothstep(.22,.62,deposit+.31*fracture+.18*line);
      ice=max(ice,snowfall*smoothstep(.03,.54,ng.y+fracture*.21));
      // Wind-packed snow in the gullies stays below exposed ribs.
      // On the wooded foothills it settles in the gaps between crowns.
      float fresh=0.;
      if(pack>0.){
        float catchment=.13*basin+.17*canyon+.026*open+.18*fracture+.32*line;
        float slope=norm.y+.46*(pack-1.)+catchment;
        float face=smoothstep(.36,.79,slope);
        float woods=.18+.49*smoothstep(-.07,.31,line+.18*fracture);
        fresh=face*mix(woods,.91,alpine)*smoothstep(.0,.69,pack);
        ice=max(ice,fresh);
      }
      float west=step(0.,sunDir.x);
      float blocked=mix(visibility.x,visibility.y,west);
      float sun=smoothstep(.01,.86,dot(norm,sunDir*vec3(2.15,1.,.112))+line*.33+.11*ice+fracture*.28);
      float lit=1.-smoothstep(4.,14.,max(0.,blocked-220.*daylight));
      float alpenglow=smoothstep(-87.,415.,p.y+104.*sin(p.x*.0031));
      float twilight=dusk*smoothstep(-.068,.022,sunDir.y);
      sun*=lit*((alpenglow+.14*open)*twilight+daylight*.44);
      float cloudShadow=shadeFromClouds(p);
      vec3 receiver=(toSun*vec4(p+19.*norm,1.)).xyz;
      sun*=mix(.66,1.,daylightAt(receiver))*(1.-.56*cloudShadow*daylight);
      float ao=clamp(.63+.41*norm.y+.54*line+.13*fault,.33,1.05);
      float sideLight=dot(norm,vec3(-.69,.67,-.23))*.5+.5;
      vec3 slate=vec3(.035,.041,.046)*(.73+line*1.26+sideLight*.68);
      vec3 trees=vec3(.016,.022,.026)*(.83+line*.81+sideLight*.46);
      float treeline=smoothstep(-526.,-6.,p.y+90.*line)*alpine;
      vec3 base=mix(trees,slate,treeline);
      base=mix(base,vec3(.122,.124,.129),fan*.84);
      base*=mix(1.,clamp(.89+1.50*fracture-.38*canyon,.18,2.4),alpine);
      vec3 sky=mix(base,vec3(.179,.197,.255)*(.94+.3*line),ice)*ao;
      vec3 gold=mix(vec3(1.,.328,.082),vec3(.61,.58,.53),daylight)*sun*mix((1.02+line)*(.21+.79*treeline),2.52,ice);
      gold*=mix(1.,clamp(.87+1.42*fracture,.14,1.84),1.-ice);
      gold+=snowfall*twilight*vec3(.89,.409,.124)*open*max(.0,norm.y)*(.24+.76*lit);
      sky+=fresh*vec3(.072,.093,.121)*ao;
      gold*=1.-.86*winter;
      if(moonPower>.0001){
        float direct=max(0.,dot(norm,moonDir));
        float vis=daylightAt(receiver);
        float scatter=.22+.78*max(0.,ng.y);
        vec3 silver=vec3(.46,.61,.72);
        float light=direct*(.15+.85*vis)+.34*scatter;
        sky+=moonPower*silver*light*mix(.24,1.85,ice)*(.86+.26*line);
      }
      sky+=vec3(.013,.029,.003)*daylight*(1.-treeline);
      vec3 struck=vec3(0.);
      if(storm>.0){
        // Keep the ribs, avalanche tracks and blue shadow side separate
        // as the cloud front rolls in from the west.
        float heavy=smoothstep(.0,.78,storm*(1.-.19*clamp(p.x/max(1.,-p.z),-1.,1.)));
        gold*=1.-heavy;
        sky*=1.-heavy*(.18+.36*moonPower);
        if(flash>0.){
          vec3 from=vec3(boltX*boltDepth,.108*boltDepth,-boltDepth)-p;
          float d2=dot(from,from);
          float beam=clamp(dot(norm,normalize(from))+.23*line+.15*fracture,.0,1.);
          float rim=pow(1.-abs(clamp(dot(norm,normalize(p)),-1.,1.)),3.);
          float exposure=1./(1.+d2*.000000095);
          float flutter=.36+.64*max(0.,norm.y);
          vec3 albedo=mix(base,vec3(.59,.66,.72),ice)*ao;
          struck=albedo*(.48*flutter+exposure*(3.46*beam+.8*rim+.42*flutter));
        }
      }
      gl_FragColor=vec4(applyHaze(sky+gold,p,struck)+mistLighting(p),1.);
    }`
  })
  const slopes=foothills.map((keys,i)=>slope(scene,rock,'Wooded slope '+(i+1),keys,...distances[i],i,904,39,0))
  slope(scene,rock,'Glaciers · drainage divide',snowline,7500,10300,7,2304,124,2)
  slope(scene,rock,'Foothills · gullies',ramparts,4080,6370,5,2056,112,1)
  slope(scene,rock,'Spur · north face',[
    [-1800,161],[-690,148],[-130,231],[0,212],[220,269],[316,245],[396,270],
    [491,225],[564,241],[674,333],[735,417],[842,465],[904,412],[983,300],
    [1073,247],[1130,213],[1166,172],[1184,163],[1193,166],[1212,147],[1238,139],[1259,157],
    [1325,225],[1393,192],[1478,155],[1521,149],[1539,125],[1554,134],[1571,118],[1595,127],[1630,93],[1800,159],
    [1964,141],[2157,105],[2353,172],[2840,112],[3400,65]
  ],2710,4060,11,2396,120,1)
  carveValley(scene,rock,light)
  return slopes
}

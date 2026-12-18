// Offline stereo foley for Campfire. Run node scripts/ambience.mjs
// with ffmpeg + libmp3lame. No samples, music or network calls are used.
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {DURATION,STRIKES,POPS,weatherAt,fireSoundAt} from '../src/score.js'

const rate=48000, count=Math.round(DURATION*rate), tau=2*Math.PI
const left=new Float32Array(count), right=new Float32Array(count)
const fireL=new Float32Array(count), fireR=new Float32Array(count)
let seed=0x9e3779b9
function rnd(){
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
  return (seed>>>0)/4294967296
}
const between=(a,b)=>a+(b-a)*rnd()
const db=n=>10**(n/20)
const levels={fire:db(-8),crackle:db(-10),rain:db(4),thunder:db(3)}
const sat=x=>Math.min(1,Math.max(0,x))
const ramp=x=>sat(x)**2*(3-2*sat(x))
const toFrame=t=>Math.round(t*rate)
// A band of turbulences. Unit RMS whatever the centre or the resonance.
function band(f,q){
  const w=tau*f/rate,a=Math.sin(w)/(2*q),b=Math.sqrt(12*a/(1+a))
  const c=2*Math.cos(w)/(1+a),d=(a-1)/(1+a)
  let x=0,xx=0,y=0,yy=0
  return ()=>{
    const v=b*(rnd()-.5),out=v-xx+c*y+d*yy
    xx=x;x=v;yy=y;y=out
    return out
  }
}

// Mapped to the same gusts as the smoke and grass. Slow envelopes are
// interpolated between blocks, independently of the display frame rate.
function landscape(){
  const rumble=band(69,1.3),roar=band(131,1.2),log=band(316,.95),fizz=band(1740,.77)
  const drive=band(4.5,.9),flicker=band(11,.6),heatAir=band(38,.77)
  const flanks=[left,right].map(dst=>({
    dst,pines:band(515,1.44),leaves:band(1440,.9),
    wind:band(181,1.2),pineAir:band(3030,.67),stream:band(4200,.62),
    ground:band(603,.59),drops:band(2461,.64),steam:band(6700,.84)
  }))
  const block=240
  let a=weatherAt(0)
  for(let i=0;i<count;i+=block){
    const t=i/rate,b=weatherAt(t+block/rate)
    const eddy=1+.2*Math.sin(1.9*t)+.18*Math.sin(t*.75+1)+.09*Math.sin(3.63*t)
    const swell=.88+.16*Math.sin(.82*t)+.12*Math.sin(2.14*t+.75)
    for(let n=i;n<i+block&&n<count;n++){
      const u=(n-i)/block
      const fire=a.heat+u*(b.heat-a.heat)
      const wind=.118*eddy+(a.gust+u*(b.gust-a.gust))*(.81+.21*eddy)
      const rain=(a.rain+u*(b.rain-a.rain))*swell
      const hot=fire*(1+.173*drive()+.086*flicker()+.032*heatAir())
      const burn=levels.fire*hot*(.012*roar()+.0046*log()+.00172*fizz())
      fireL[n]=burn
      fireR[n]=burn*.87
      const valley=wind*.036*rumble()
      for(const side of flanks){
        const air=wind*(.017*side.wind()+.0097*side.pines()+.0051*side.leaves()+.0026*side.pineAir())
        const water=rain*(.012*side.ground()+.009*side.drops()+.0027*side.steam())
        side.dst[n]+=valley+air+levels.rain*water+.0007*side.stream()
      }
    }
    a=b
  }
}

// Tiny brittle fractures in pitch pockets, fired in irregular clusters.
// Thick pieces splitting excite a slower, lower mode in the log.
function pop(t,gain,x,size){
  const offset=toFrame(t),delay=Math.round(24*x)
  const pitch=between(1240,2600)/(1+size*1.7)
  const wood=band(pitch,between(1,2.1)),air=band(pitch*2.56,.66),ash=band(between(3170,8730),1.1)
  const decay=between(.001,.003)+size*size*.013
  const damp=Math.exp(-1/(rate*decay)),fast=Math.exp(-1/(rate*(.00055+size*.001)))
  const l=gain*Math.sqrt(1-x),r=gain*Math.sqrt(1+x)
  let env=1,burst=1
  const end=Math.min(count-32,offset+toFrame(decay*6))
  for(let i=offset;i<end;i++){
    const v=(.38*wood()*env+.56*air()*burst+.43*ash()*burst)*Math.min(1,(i-offset)/3)
    fireL[i]+=l*v
    fireR[i-delay]+=r*v
    env*=damp;burst*=fast
  }
}
function hearth(){
  for(let t=.031;t<DURATION;t+=.011-Math.log(1-rnd())*.083){
    const {heat,gust}=weatherAt(t)
    if(rnd()>=heat)continue
    const x=between(-.46,.17),size=rnd()**2
    const gain=levels.crackle*heat*(.045+.154*size)*between(.4,1.2)*(1+gust*.5)
    pop(t,gain,x,size)
    const fragments=1+Math.floor(rnd()**2*14)
    for(let i=0;i<fragments;i++){
      pop(t+.002+(.06+.13*size)*rnd()**2,gain*between(.064,.63),x+between(-.075,.075),size*rnd()*.7)
    }
  }
  // The silvery sparks have their own transients. The smaller fragments
  // come from the same spot, just after the pocket in the log gives way.
  seed=0x75ed6a33
  for(const {t,power} of POPS){
    const x=between(-.31,-.08)
    const gain=levels.crackle*(.13+.117*power)
    pop(t,gain,x,.89)
    // Let the hollow split in the timber ring briefly under the crack.
    const body=band(between(305,441),4.5),at=toFrame(t)
    for(let i=0;i<toFrame(.092);i++){
      const thud=gain*.61*body()*Math.exp(-i/(rate*.019))*ramp(i/(rate*.0015))
      fireL[at+i]+=thud
      fireR[at+i+4]+=thud*.86
    }
    for(let i=0;i<5;i++){
      pop(t+.006+between(0,.095)*rnd(),gain*between(.12,.42),x+between(-.1,.1),between(.09,.54))
    }
  }
  // Keep the original random stream for the hiss independent of the pops.
  seed=0xfefd667e
  // Sizzling wood and short jets of steam as the first drops reach the coals.
  for(let t=0;t<DURATION;t+=between(.04,.38)){
    const {heat,rain}=weatherAt(t)
    if(rnd()>Math.sqrt(heat)*(.14+1.4*rain))continue
    const hot=band(between(2600,5350),1.45),mist=band(1160,.71)
    const len=between(.08,.57),gain=(.0028+.021*rain)*Math.sqrt(heat)*between(.52,1.22)
    const start=toFrame(t),end=Math.min(count,start+toFrame(len))
    for(let i=start;i<end;i++){
      const u=(i-start)/(end-start)
      const hiss=gain*(.57*hot()+mist())*Math.min(1,u*19)*(1-u)**2
      fireL[i]+=levels.fire*hiss;fireR[i]+=.78*levels.fire*hiss
    }
  }
}

// Separate near field raindrops from the diffuse rain across the valley.
// Water pockets ring with an upward chirp, rock and earth have a short splash.
function patter(){
  for(let t=0;t<DURATION;t+=.05){
    const {rain,wet}=weatherAt(t)
    const drops=Math.floor(rnd()+rain*24+wet*.18)
    // Let puddles remain wet without isolated ticks once the rain stops.
    const level=levels.rain*ramp(rain/.12)
    for(let j=0;j<drops;j++){
      const start=toFrame(t+.05*rnd()),x=between(-.92,.92),delay=Math.round(29*x)
      const near=rnd()**4,water=rnd()<.095*wet
      const l=Math.sqrt(1-x),r=Math.sqrt(1+x),g=level*(.008+.063*near)*between(.4,.96)
      const splash=band(between(700,4000),between(.54,1.57)),ring=band(between(340,1830),2.8)
      const pitch=tau*between(920,2710)/rate
      const fall=between(.00072,.0023)+near*.0019
      const end=Math.min(count-32,start+toFrame(6*fall))
      const damp=Math.exp(-1/(rate*fall))
      let env=1
      for(let i=start;i<end;i++){
        const age=i-start
        const hit=.45*splash()+.31*ring()
        const bubble=water ? .38*Math.sin(age*pitch*(1+.0004*age)):0
        const v=g*env*(hit+bubble)*Math.min(1,age*.146)
        left[i]+=l*v;right[i-delay]+=r*v
        env*=damp
      }
    }
  }
}

// Hard little ice pellets, with a briefer, higher click than the rain.
// Each ricochet loses speed, keeping the pitch and pan of the first hit.
function hailstones(){
  for(let t=0;t<DURATION;t+=.01){
    const {hail}=weatherAt(t)
    if(!hail)continue
    const pellets=Math.floor(hail*1.35+rnd())
    for(let j=0;j<pellets;j++){
      const x=between(-.9,.9),size=rnd(),near=rnd()**4
      const pitch=between(1340,2970)/(1+size*.7)
      const lag=Math.round(26*x),l=Math.sqrt(1-x),r=Math.sqrt(1+x)
      let start=toFrame(t+.01*rnd()),flight=between(.04,.144)
      let gain=(.013+.116*near)*(.63+.37*size)*ramp(hail/.32)
      for(let hit=0;hit<3;hit++){
        const knock=band(pitch,between(2.7,4.4)),tap=band(pitch*2.7,1.66)
        const ring=tau*(pitch+3100)/rate
        const edge=band(between(6720,9820),1.2)
        const length=toFrame(.002+.006*size),stop=Math.min(count-32,start+length*5)
        for(let i=start;i<stop;i++){
          const age=i-start,u=age/length
          const v=gain*Math.min(1,age*.44)*((.48*knock()+.42*Math.sin(age*ring))*Math.exp(-u)+
            (.74*tap()+.56*edge())*Math.exp(-u*3.47))
          left[i]+=l*v
          right[i-lag]+=r*v
        }
        if(rnd()<.42)break
        start+=toFrame(flight)
        flight*=.47;gain*=.46
      }
    }
  }
}

// A short, fluted call in the first sunrise and a quieter answering
// trill from across the valley. Each syllable has its own pitch contour
// (onset, middle, release) and a little roughness from the air stream.
function birdsong(){
  function phrase(start,pan,gain,notes){
    const song=new Float32Array(toFrame(1.65))
    for(const [offset,len,f0,f1,f2,amp] of notes){
      const at=toFrame(offset),samples=toFrame(len)
      const breath=band(f1*1.38,1.2),flutter=band(38,.74),warble=between(14,32)
      let phase=0
      for(let i=0;i<samples;i++){
        const t=i/rate,u=i/samples
        const hz=u<.41?f0+(f1-f0)*ramp(u/.41):f1+(f2-f1)*ramp((u-.41)/.59)
        const trill=Math.sin(tau*warble*t)
        const lift=ramp(u*8)*(1-ramp((u-.57)/.43))
        phase+=tau/rate*hz*(1+.012*trill+.006*flutter())
        const tone=Math.sin(phase)+(.046+.092*(1-lift))*Math.sin(2*phase+.3)
        song[at+i]+=amp*lift*(1+.09*trill)*(tone+.07*breath())
      }
    }
    // Both birds are outdoors. Sparse hill reflections, no room reverb.
    function path(time,x,level){
      const at=toFrame(start+time),lag=Math.round(27*x)
      const l=gain*level*Math.sqrt(1-x),r=gain*level*Math.sqrt(1+x)
      for(let i=0;i<song.length;i++){
        left[at+i]+=l*song[i]
        right[at+i-lag]+=r*song[i]
      }
    }
    path(0,pan,1)
    for(let i=0;i<18;i++){
      const delay=.046+i*.016+between(.001,.013)
      path(delay,between(-.93,.93),between(-.16,.16)*Math.exp(-delay*5))
    }
  }
  phrase(2.19,-.52,.023,[
    [0,.117,1740,2360,2170,.8],[.137,.169,2180,1950,1420,1],
    [.366,.101,1550,2180,1850,.94],[.531,.155,1900,1780,2430,.73],
    [.71,.075,2440,2680,2260,.45],[.952,.066,2890,3470,2800,.49],
    [1.029,.073,3080,3500,2570,.54],[1.113,.09,2780,3310,2230,.43],
    [1.215,.103,2470,3190,2110,.31]
  ])
  phrase(4.79,.66,.012,[
    [0,.114,2060,2660,2410,.81],[.14,.154,2420,2160,1670,.94],
    [.408,.077,2770,3520,2310,.73],[.496,.07,3020,3720,2280,.67],
    [.621,.116,2710,3240,1870,.52]
  ])
}

// A shock wave is joined by out-of-phase arrivals from bends higher up
// the channel. The farther the bolt, the less edge survives in the valley.
function thunder({t,x,power,delay},index){
  const when=toFrame(t+delay),near=sat(1-delay/3.6),level=levels.thunder*(.25+.75*power)
  const length=toFrame(8.7),peal=new Float32Array(length)
  const low=band(between(37,54),1.97),middle=band(between(73,98),1.46),ridge=band(213,1.12)
  const roar=band(461,.89),rip=band(1080,.85),crack=band(2890,.73)
  const drift=band(2.42,1.13),ripple=band(9.8,.78)
  const spread=.004+.27*(1-near)**3,fade=between(1.47,2.38)
  const repeat=.121+.027*(index%3)
  // The compressed first evening puts several peals less than a second
  // apart. Let the low echo recede ahead of a following wave while
  // keeping each strike's attack, acoustic delay and gain intact.
  const next=STRIKES[index+1]
  const gap=next ? next.t+next.delay-t-delay : Infinity
  const release=Math.max(.31,.44*gap)
  for(let i=0;i<length;i++){
    const u=i/rate,b=u-repeat
    const front=ramp(u/spread)*Math.exp(-u/.117)+(b>0?.49*ramp(b/spread)*Math.exp(-b/.121):0)
    const swell=Math.max(.15,1+.28*drift()+.12*ripple())
    const body=ramp(u/(spread+.013))*Math.exp(-u/.69)*swell
    const tail=ramp(u/(.14+spread))*Math.exp(-u/fade-Math.max(0,u-release)*.96)*swell
    const drum=(1+.3*(1-near))*(.074*low()+.064*middle()+.025*ridge())
    const sharp=Math.exp(-u/.041)+(b>0?.47*Math.exp(-b/.028):0)
    const snap=.083*roar()+(.057+.16*sharp)*rip()+(.033+.097*sharp)*crack()
    peal[i]=level*((.97*body+tail)*drum+(front+.15*body)*snap*near**2)
  }
  for(const start of [0,repeat]){
    for(let k=0;k<36;k++){
      const width=between(.0015,.008)+(1-near)*.0063
      const begin=toFrame(start+between(.001,.22)*rnd()**2)
      const n=toFrame(width)
      const amp=level*near*between(-.106,.106)*(start ? .65 : 1)
      for(let j=0;j<n;j++){
        const w=j/n
        peal[begin+j]+=amp*(1-2*w)*Math.min(1,w*31,(1-w)*31)
      }
    }
  }
  // An irregular train of smaller impacts rolls between the peaks.
  for(let k=0;k<8;k++){
    const start=toFrame(between(.31,2.88)),width=between(.28,.99)
    const strength=level*between(.018,.056)*Math.exp(-start/rate*1.18)
    const echo=band(between(106,276),.86)
    for(let i=0;i<width*rate;i++){
      const u=i/(width*rate)
      peal[start+i]+=strength*echo()*ramp(u*23)*(1-u)**1.62
    }
  }
  // Multiscale early reflections off the two opposing rock faces. Random
  // scattering and high-end losses keep echoes from sounding like repeats.
  function bounce(offset,pan,amp,hz){
    const base=when+toFrame(offset),lag=Math.round(25*pan),l=amp*Math.sqrt(1-pan),r=amp*Math.sqrt(1+pan)
    const alpha=1-Math.exp(-tau*hz/rate)
    let z=0
    for(let j=0;j<length&&j+base<count-32;j++){
      z+=(peal[j]-z)*alpha
      left[base+j]+=l*z;right[base+j-lag]+=r*z
    }
  }
  bounce(0,1.2*x,1,310+15860*near**2)
  let time=.006
  for(let k=0;k<42;k++){
    const pan=(k%2?1:-1)*between(.16,.97)
    time+=between(.006,.021)+k*.0023*rnd()
    const amp=between(.101,.255)*Math.exp(-time/1.26)
    bounce(time,pan,amp*(rnd()<.5?1:-1),between(173,627)/(1+time))
  }
}

// Small pockets of turbulent air in the crowns pass from left to right.
// Two moving resonances alternate, briefly audible between the peals.
function gusts(){
  for(let t=0;t<DURATION;t+=between(.39,1.8)){
    const {gust}=weatherAt(t)
    if(gust<.03)continue
    const f=between(207,539),gale=band(f,6.8),foliage=band(f*1.9,1.76)
    const len=between(.6,2.71),gain=between(.005,.017)*gust
    const start=toFrame(t),end=Math.min(count,start+toFrame(len))
    for(let i=start;i<end;i++){
      const u=(i-start)/(end-start)
      const whoosh=gain*(gale()+.53*foliage())*Math.sin(Math.PI*u)**2
      left[i]+=(1-.81*u)*whoosh;right[i]+=(.34+.6*u)*whoosh
    }
  }
}
landscape()
hearth()
// Original sequence boundaries. Changing how many pops the fire emits must
// never change a gust, the placement of drops or the voices of the thunder.
seed=0xac24b588
patter()
seed=0x595738f2
gusts()
seed=0xfe2293e7
STRIKES.forEach(thunder)
seed=0x612c3965
hailstones()
seed=0x5092c5ef
birdsong()
// Gentle tape ceiling and a short edge taper for a click-free loop.
const stereo=new Float32Array(count*2)
for(let i=0;i<count;i++){
  // Gate the whole stereo hearth after synthesis, including delayed
  // fragments and steam tails from the last hot log.
  const fire=fireSoundAt(i/rate)
  fireL[i]*=fire
  fireR[i]*=fire
  const edge=ramp(Math.min(i,count-1-i)/(.046*rate))
  const gain=edge*db(1.5)
  stereo[2*i]=.55*Math.tanh(gain*(left[i]+fireL[i])/.55)
  stereo[2*i+1]=.55*Math.tanh(gain*(right[i]+fireR[i])/.55)
}
// Check both channels where the story leaves only an ember, including
// the ends of the decays. A live winter flame should still be audible.
let silentFrames=0,winterFlame=false
for(let i=0;i<count;i+=240){
  const {heat,pack}=weatherAt(i/rate)
  if(pack>.99 && Math.abs(fireL[i])+Math.abs(fireR[i])>1e-5)winterFlame=true
  if(heat>Number.EPSILON)continue
  for(let j=i;j<Math.min(i+240,count);j++){
    if(fireL[j]!==0||fireR[j]!==0)throw Error('Fire still audible at '+j/rate+' s')
    silentFrames++
  }
}
if(!silentFrames||!winterFlame)throw Error('Expected a silent ember and an audible winter flame')
const output=fileURLToPath(new URL('../audio/ambience.mp3',import.meta.url))
const result=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','f32le',
  '-ar',String(rate),'-ac','2','-i','pipe:0','-c:a','libmp3lame','-b:a','192k',
  '-metadata','title=Campfire · Ambience',output],{input:stereo})
if(result.status!==0)throw result.error??new Error(String(result.stderr))
console.log(`${output} • ${count} frames • ${DURATION} s`)

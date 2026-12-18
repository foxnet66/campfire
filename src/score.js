// One complete performance per track. Time is in seconds, x is x / -z
// in the valley. An acoustic delay follows each visible discharge.
export const DURATION=143.2
export const DAY=DURATION/3
export const REKINDLE=32.5
export const STRIKES=[
  {t:14.5,x:-.29,power:.26,depth:4800,delay:3.85},
  {t:16.87,x:.32,power:.51,depth:3550,delay:2.8},
  {t:18.71,x:-.16,power:.68,depth:2750,delay:1.75},
  {t:20.9,x:.43,power:.35,depth:3300,delay:2.40},
  {t:23.65,x:.125,power:.92,depth:1610,delay:.66},
  {t:25.04,x:-.37,power:.53,depth:2340,delay:1.46},
  {t:26.30,x:.21,power:1,depth:950,delay:.29},
  {t:28.67,x:-.105,power:.45,depth:3850,delay:2.65},
  {t:30.54,x:.36,power:.23,depth:5200,delay:4.20}
]
// Each burst of incandescent fragments and its pop use the same cue.
export const POPS=[
  [1.71,.76],[6.56,.86],[9.17,.54],[15.52,.83],[18.03,.71],[21.22,.92],
  [38.75,.55],[42.91,.73],[48.28,.97],[53.15,.59],[59.04,.78],[64.37,.93],
  [69.57,.79],[72.84,.76],[78.31,.53],[83.24,.63],[89.47,.60],[94.7,.56],
  [99.15,.68],[104.2,.65],[109.27,.83],[114.4,.72],[121.08,.94],
  [124.56,.58],[129.78,1],[134.71,.67],[139.8,.81]
].map(([t,power])=>({t,power}))
export const wrap=t=>((t%DURATION)+DURATION)%DURATION
const clamp=x=>Math.min(1,Math.max(0,x))
function smooth(a,b,t){
  const u=clamp((t-a)/(b-a))
  return u*u*(3-2*u)
}
// Use the solar clock even when the soundtrack loops in mid-dawn.
// The blades bead up before first light. The shelf warms up later.
export function morningAt(hour){
  return {
    dew:smooth(3,5.08,hour)*(1-smooth(6.38,8.65,hour)),
    evaporation:smooth(5.04,6.42,hour)*(1-smooth(7.16,10.12,hour))
  }
}
// The last ember stays silent. The second night has a small live flame.
export function fireSoundAt(t){
  return (1-smooth(21.3,26.35,t)+smooth(34.85,43.2,t))*
    (1-.7*smooth(66,78,t)+.7*smooth(98,114,t))
}
export function weatherAt(t){
  const rise=(a,b)=>smooth(a,b,t)
  const span=(a,b,c,d)=>rise(a,b)*(1-rise(c,d))
  const storm=span(11.4,21,28.2,34.8)
  const hail=span(21.15,23.72,26.8,28.62)
  const ice=span(21.6,28.26,49,57.88)
  const winter=span(59.5,68.6,74.54,80.8)
  const snow=span(63.64,70.6,74.4,81.2)
  const pack=span(64.5,82,99,115)
  const melt=span(99,115,116,119)
  const aurora=span(76.4,81.4,88.42,93.34)
  const gust=(span(12.5,22,27,34.5)+.57*span(60.2,70.85,74,81.3))*
             (.79+.12*Math.sin(1.43*t)+.07*Math.sin(3.35*t)+.04*Math.sin(.53*t))
  const rain=(.17*rise(15,17.1)+.83*rise(17.1,22.26))*(1-rise(27.5,31.1))*(1-.39*hail)
  const wet=span(15,22,31,43)+.49*span(49,54,56,61)+.66*span(101,111,113,120)
  const heat=1-.23*rise(16.6,21)-.47*rise(21,24.6)-.3*rise(24,26.5)
            +rise(REKINDLE,43.5)-.57*rise(65.9,74)-.19*rise(73,80)
            +.035*Math.sin(t*1.63)*span(72,79,98,103)+.76*rise(97.8,114)
  let flash=0,boltX=0,strike=-1,arc=0
  for(let i=0;i<STRIKES.length;i++){
    const {t:start,x,power}=STRIKES[i]
    const age=t-start+1e-8
    if(age<-.16||age>1.55)continue
    // Charge inside the clouds, a fast return stroke and a dimmer restrike.
    const delta=.121+.027*(i%3)
    const pulse=(a,len)=>a<0?0:Math.exp(-a/len)
    const leader=rise(start-.16,start)*(1-rise(start,start+.09))
    arc=power*Math.min(1,pulse(age,.098)+.74*pulse(age-delta,.081))
    flash=power*Math.min(1,.15*leader+.87*pulse(age,.166)+.55*pulse(age-delta,.19)+.13*pulse(age,.49))
    boltX=x
    strike=i
  }
  return {storm,gust,rain,wet,hail,ice,winter,snow,pack,melt,aurora,boltDepth:STRIKES[strike]?.depth??3000,heat:heat<1e-8?0:clamp(heat),flash,boltX,strike,arc}
}

// Stretch dawn and dusk, keeping both altitude and angular velocity
// continuous across each sunrise and the end of the music.
const keys=[[0,5.55],[4,6.42],[7.6,8.4],[13.2,12.55],[18,16.1],
            [21.9,17.74],[25.3,18.3],[28,19.37],[31.2,22],[34,24],
            [40,27.35],[44.5,29.03],[DAY,29.55]]
const slopes=keys.slice(1).map(([s,h],i)=>(h-keys[i][1])/(s-keys[i][0]))
const velocity=keys.map((_,i)=>2/(1/slopes[(i+slopes.length-1)%slopes.length]+1/slopes[i%slopes.length]))
export function solarHour(t){
  const u=wrap(t)%DAY
  const i=keys.findIndex(([s])=>s>u)-1
  const [a,start]=keys[i],[b,end]=keys[i+1],f=(u-a)/(b-a)
  return (start+(end-start)*(3-2*f)*f*f+
    (b-a)*f*(1-f)*((1-f)*velocity[i]-f*velocity[i+1]))%24
}
// Integrate a rising and falling wind speed. The advection and fire
// animation continue through the seam while the sun completes three orbits.
function travel(t){
  const ramp=(a,b)=>{const u=clamp((t-a)/(b-a));return (b-a)*u*u*.5+Math.max(0,t-b)}
  return 1.34*t+2.35*(ramp(12,21)-ramp(28,35))+1.1*(ramp(60,70)-ramp(75,82))
}
export function cloudPhase(seconds){
  return Math.floor(seconds/DURATION)*travel(DURATION)+travel(wrap(seconds))
}

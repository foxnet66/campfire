import {cloudPhase,morningAt,solarHour,weatherAt,wrap as loop} from './score.js'
import * as T from 'three'

const smooth=T.MathUtils.smoothstep
const wrap=h=>((h%24)+24)%24
export function solarClock(scene,renderer){
  const ambient=new T.HemisphereLight(0xd3e2ff,0xa6a0ad,1.98)
  const sun=new T.DirectionalLight(0xffce98,1.48)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-3.7,right:3.7,top:2.5,bottom:-2.5,near:.25,far:16})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048,1536)
  sun.shadow.normalBias=.0021;sun.shadow.bias=-.00015;sun.shadow.radius=3
  sun.shadow.autoUpdate=false
  scene.add(ambient,sun)
  const light={moonDir:{value:new T.Vector3()},moonPower:{value:0},sunDir:{value:new T.Vector3()},daylight:{value:0},dusk:{value:1},cloudTime:{value:0},hour:{value:17.75}}
  for(const name of ['storm','gust','rain','wet','hail','ice','winter','snow','pack','melt','aurora','heat','flash','boltX','boltDepth','storyTime','dew','evaporation'])light[name]={value:0}
  let lastSun=-100,lastStrike=-1
  const electric=new T.Color(.59,.77,1)
  const bolt=new T.Vector3()
  const moonColour=new T.Color(0xc4deff)
  const orange=new T.Color(0xffb471),white=new T.Color(0xfff3e5)
  function update(seconds,hour){
    const t=loop(seconds)
    const hours=hour===undefined?solarHour(t):wrap(hour)
    const weather=weatherAt(t)
    const morning=morningAt(hours)
    light.dew.value=morning.dew
    light.evaporation.value=morning.evaporation
    const {storm,flash,boltX,winter,aurora,ice,pack}=weather
    for(const key in weather)if(light[key])light[key].value=weather[key]
    light.storyTime.value=t
    const phase=(hours-12)*Math.PI/12
    const x=-.444*Math.sin(phase), y=.824*Math.cos(phase)
    const dir=light.sunDir.value.set(x,y,-Math.sqrt(1-x*x-y*y))
    const day=smooth(y,.055,.40)
    const dusk=(1-day)*smooth(y,-.19,.01)
    const night=1-day-dusk
    const a=hours*Math.PI/12
    const moon=light.moonDir.value.set(-.112-.536*Math.sin(a),.101*Math.cos(a),-1).normalize()
    const moonPower=light.moonPower.value=night*smooth(moon.y,-.038,.082)*smooth(-y,.025,.115)
    light.daylight.value=day;light.dusk.value=dusk
    light.hour.value=hours
    light.cloudTime.value=cloudPhase(seconds)
    sun.intensity=3.45*day+1.62*dusk*smooth(y,-.02,.04)
    sun.color.copy(orange).lerp(white,day)
    const lunar=moonPower>0 && sun.intensity===0
    if(lunar){
      sun.intensity=(1.03+.23*ice)*moonPower
      sun.color.copy(moonColour)
    }
    ambient.color.setRGB(.63*day+.62*dusk+.36*night,.80*day+.76*dusk+.54*night,1)
    ambient.intensity=2.81*day+2.42*dusk+.47*night
    ambient.intensity+=(.22+.07*ice+.055*pack)*moonPower
    renderer.toneMappingExposure=.85*day+1.*dusk+1.12*night
    // Reuse the directional shadow camera for the brightest light source.
    // Rain leaves a blue diffuse skylight when the sun is completely masked.
    const impact=flash>.035?weather.strike:-1
    sun.intensity*=1-.984*storm
    ambient.color.lerp(electric,storm*.82)
    ambient.intensity*=1-storm*(.42+.34*day)
    ambient.intensity+=.13*storm+flash*1.74
    // Snow clouds diffuse the direct key, while reflected snow lights
    // the hollows. Keep the warm point light at the fire independent.
    sun.intensity*=1-.88*winter
    ambient.intensity*=1-.43*winter*day
    ambient.intensity+=.16*winter+.14*pack
    ambient.color.lerp(electric,.55*winter)
    ambient.color.g+=.14*aurora
    if(impact>=0){
      bolt.set(boltX,.43,-1).normalize()
      sun.color.lerp(electric,Math.min(1,flash*9))
      sun.intensity+=flash*7.9
    }
    if(sun.intensity>0 && (Math.abs(lastSun-hours)>.0009 || impact!==lastStrike)){
      sun.position.copy(impact>=0?bolt:lunar?moon:dir).multiplyScalar(7)
      sun.shadow.needsUpdate=true
      lastSun=hours;lastStrike=impact
    }
    return weather
  }
  update(0)
  return {light,ambient,sun,update,get hour(){return light.hour.value}}
}

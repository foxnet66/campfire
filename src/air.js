// Atmosphere and ice-light scattering in linear radiance. Bearings are
// measured on the same down-valley projection as the lightning channels.
export const stormLight=`
uniform float storm, rain, gust, wet, flash, boltX, boltDepth, storyTime;
uniform float winter, snow, pack, aurora;
const vec3 electric=vec3(.62,.76,1.);
float overcastLight(){
  return .301+.699*daylight+.35*dusk;
}
float sheetLight(float bearing){
  float dx=bearing-boltX;
  return flash*(.11+.39*exp(-8.*dx*dx)+.68*exp(-67.*dx*dx));
}
vec3 skyWash(){
  vec3 lead=vec3(.078,.125,.164);
  vec3 slate=vec3(.063,.107,.166);
  return mix(slate,lead,daylight+dusk)*overcastLight();
}
vec3 snowLight(){
  return vec3(.034,.062,.105)+vec3(.21,.291,.388)*daylight+vec3(.121,.138,.178)*dusk;
}
`

// Valley inversion and atmospheric perspective in linear radiance.
export const aerial=`
uniform vec3 sunDir,moonDir;
uniform float moonPower;
uniform float daylight,dusk,cloudTime,hour;
${stormLight}
vec3 applyHaze(vec3 col,vec3 p,vec3 discharge){
  float range=length(p-cameraPosition);
  float h=smoothstep(-560.,400.,p.y);
  float tau=range*mix(.00029,.000057,h);
  float veil=1.-exp(-tau);
  float glow=1.-smoothstep(.0,.50,abs(p.x/range-sunDir.x));
  float rim=glow*smoothstep(2200.,10400.,range);
  vec3 air=mix(vec3(.060,.080,.108),vec3(.107,.137,.188),h);
  air+=vec3(.039,.042,.054)*exp(-abs(range-2300.)*.0011);
  air+=rim*vec3(.13,.063,.029);
  float pass=smoothstep(.01,.26,p.x/range)*(1.-smoothstep(.38,.57,p.x/range));
  air+=dusk*pass*vec3(.043,.047,.061)*(1.-smoothstep(1450.,3100.,range));
  float night=1.-daylight-dusk;
  air=air*dusk+vec3(.218,.346,.54)*daylight+vec3(.008,.015,.037)*night;
  vec3 reflectance=col;
  col*=dusk+daylight*1.65+night*vec3(.07,.105,.174);
  air+=moonPower*vec3(.012,.021,.028);
  if(moonPower>0.){
    float reflected=moonPower*(1.-storm);
    air+=reflected*vec3(.004,.008,.012);
    col+=reflected*vec3(.009,.015,.022)*reflectance;
  }
  if(aurora>0.){
    float bearing=p.x/max(1.,-p.z);
    float wash=aurora*(.52+.48*cos(bearing*6.2+.49*storyTime));
    air+=vec3(.001,.036,.023)*wash;
    col+=vec3(.004,.038,.019)*reflectance*wash;
  }
  if(winter>0.){
    // The scattering length is shortest underneath the snow clouds.
    // Near trees keep their contrast while the back wall fades out.
    float cloud=range*(.000089*winter+.000234*snow);
    veil=1.-exp(-tau-cloud);
    vec3 fill=snowLight()*(.65+.31*h);
    air=mix(air,fill,winter);
    col=mix(col,reflectance*vec3(.58,.68,.77)*(.26+.74*daylight+.43*dusk),winter*.52);
  }
  if(storm>0.){
    // Depth, not a screen overlay, controls the loss of contrast. A roughly
    // kilometre-wide illuminated column is visible behind the dark spurs.
    float overcast=smoothstep(.04,.94,storm);
    float flight=sheetLight(p.x/max(1.,-p.z));
    float low=1.-smoothstep(-430.,310.,p.y);
    float fog=range*(.000092+.00014*low)*(.52*storm+.48*rain);
    veil=1.-exp(-tau-fog);
    vec3 bounced=skyWash()*(.65+.43*low);
    bounced+=vec3(.061,.019,.004)*rim*dusk*smoothstep(-.09,.075,sunDir.y);
    air=mix(air,bounced,overcast)+electric*flight*(.18+.16*low);
    vec3 mineral=mix(reflectance,vec3(dot(reflectance,vec3(.24,.67,.09))),.58);
    vec3 shadow=mineral*vec3(.18,.26,.33)*overcastLight();
    col=mix(col,shadow,overcast)+electric*discharge*flash;
  }
  return mix(col,air,veil);
}
vec3 applyHaze(vec3 col,vec3 p){
  return applyHaze(col,p,col*.57);
}
`

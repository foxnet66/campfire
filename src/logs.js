import * as THREE from 'three';

// Sheltered seam of the lowest transverse stick, inside the gap between
// the two front logs. The glimmer, reflected warmth and pilot share it.
export const coalAnchor = [-.126, .099, .181];

const TAU = Math.PI * 2;
const { sin, cos, abs, min, max, floor, hypot } = Math;
const saturate = x => Math.max(0, Math.min(1, x));
const smooth = (lo, hi, t) => {
  const x = saturate((t - lo) / (hi - lo));
  return x * x * (3 - 2 * x);
};

// Read a smaller height field from the same wood grain used for the albedo.
// A percentile stretch keeps soot black without flattening the ash highlights.
function reliefMap(map) {
  const n = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(map.image, 0, 0, n, n);
  const rgba = ctx.getImageData(0, 0, n, n).data;
  const hist = new Uint32Array(256);
  const height = new Float32Array(n * n);
  for (let k = 0; k < n * n; ++k) {
    const l = rgba[4 * k + 1];
    ++hist[l];
    height[k] = l;
  }
  function quantile(p) {
    let count = 0;
    for (let j = 0; j < 256; ++j) if ((count += hist[j]) >= p * n * n) return j;
    return 255;
  }
  const dark = quantile(.06), bright = max(dark + 1, quantile(.95));
  for (let j = 0; j < height.length; ++j) height[j] = saturate((height[j] - dark) / (bright - dark));
  function sample(u, v) {
    const ix = floor(u * n) & (n - 1), iy = floor((1 - v) * n) & (n - 1);
    return height[ix + iy * n];
  }
  return { sample, range: new THREE.Vector2(dark / 255, 255 / (bright - dark)) };
}

// The log sides, recessed split ends and embers share one indexed draw.
// Heat, occlusion, surface and local phase travel together. Negative surface
// values carry the elevation of the curling flakes on the split log.
function timberGeometry(height) {
  const pos = [], uv = [], burn = [], scale = [], indices = [];
  let seed = 92461;
  const rnd = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  function vertex(x, y, z, u, v, heat, ao, type, phase, sx = 0, sy = 0) {
    const index = pos.length / 3;
    pos.push(x, y, z);
    uv.push(u, v);
    scale.push(sx, sy);
    burn.push(heat, ao, type, phase);
    return index;
  }
  function quad(a, b, c, d) { indices.push(a,b,d, b,c,d); }
  function log(from, to, radius, heat, uSpan, facets, offset, flaked = false) {
    const origin = new THREE.Vector3(...from);
    const axis = new THREE.Vector3(...to).sub(origin);
    const len = axis.length();
    axis.normalize();
    const front = new THREE.Vector3(-axis.z, 0, axis.x).normalize();
    const top = new THREE.Vector3().crossVectors(front, axis);
    const density = from[1] > .1 ? 223 : 137;
    const nu = Math.ceil(len * density), nv = Math.ceil(radius * TAU * density);
    const u0 = rnd(), v0 = rnd(), phase = rnd() * TAU;
    const edge = [[], []];
    for (let j = 0; j <= nv; ++j) {
      const q = TAU * (j / nv - .5);
      const cq = cos(q), sq = sin(q);
      const fx = front.x * cq + top.x * sq;
      const fy = front.y * cq + top.y * sq;
      const fz = front.z * cq + top.z * sq;
      // Split, slightly bowed wood. Different facets have different burn rates.
      const corner = 1 / Math.pow(abs(cos(q + offset)) ** facets + abs(sin(q + offset)) ** facets, 1 / facets);
      const taper = .911 + .04 * cos(3 * q + phase) + .038 * sin(7 * q + phase) + .024 * sin(13 * q);
      const angular = cos(q * 7 - phase) + .55 * sin(q * 11 + phase);
      for (let k = 0; k <= nu; ++k) {
        const t = k / nu;
        const u = u0 + uSpan * t + .008 * angular + .008 * sin(q * 4 + t * 7);
        const v = v0 + j / nv + .013 * sin(t * 7 + phase) + .003 * cos(q * 5 + t * 14);
        const h = height(u,v);
        const end = min(t, 1 - t) * len / radius;
        const bevel = 1 - .085 * (1 - smooth(0, .13, end));
        const rough = .036 * sin(5 * t + phase) + .017 * cos(10 * q + 8 * t);
        // Thermal checking follows the fibres. The bark shrinks into
        // small plates, with transverse breaks cutting across the ridges.
        const sx = t * len / .047 + .19 * sin(13*t+phase+q) + .08 * angular + .05 * sin(q*5 + t*40);
        const sy = (j / nv) * Math.round(radius*TAU / .032) + .07 * sin(6*q + 9*t) + .04 * sin(15*t + phase) + phase;
        const row = floor(sy);
        // Long, partly attached flakes on the cooler front stick. Keep the
        // physical crack width independent of how many plates have fused.
        const span = flaked ? 2 + (row*2)%3 : 1;
        const split = (sx + row*.28 + .2*sin(3*row))/span;
        const cut = min(span*(.5-abs(split-floor(split)-.5)),.5-abs(sy-floor(sy)-.5));
        const groove = (.0082 - .0014*smooth(-.1,.7,fy)) * (1 - smooth(.021,.162,cut));
        const R = radius * (corner * taper + rough) * bevel - .006 * (1 - smooth(.02,.32,h)) + .0018 * h - groove;
        const chippedEnd = radius * (.09 * angular + .034 * sin(21 * q - phase) + .018 * sin(17*q + 9*t));
        const l = len * t + chippedEnd * (1 - smooth(0, .45, end));
        const x = origin.x + axis.x * l + R * fx;
        const y = origin.y + axis.y * l + R * fy;
        const z = origin.z + axis.z * l + R * fz;
        const inner = 1 - smooth(.1,.53,hypot(x,z));
        const exposure = .62 + .35 * inner + .15 * sin(t * 16 + q * 2 + phase) + .10 * angular;
        const flame = heat * exposure * (.055 + .85 * smooth(.77, -.33, fy));
        const id = vertex(x, y, z, u, v, flame, .33 + .67 * smooth(.01, .35, h), flaked ? fy-2 : 0, phase, sx, sy);
        if (j && k) quad(id - nu - 2, id - nu - 1, id, id - 1);
        if (k === 0 || k === nu) edge[k === 0 ? 0 : 1].push(id);
      }
    }
    // Uneven sawn ends with radial splits and a slightly sunken heart.
    for (let side = 0; side < 2; side++) {
      const sign = side * 2 - 1;
      const ex = origin.x + side * len * axis.x;
      const ey = origin.y + side * len * axis.y;
      const ez = origin.z + side * len * axis.z;
      const steps = 8;
      for (let j = 0; j <= nv; j++) {
        const q = TAU * (j / nv - .5), k = edge[side][j];
        const crack = max(0, sin(7 * q + phase)) ** 25;
        for (let a = 0; a <= steps; a++) {
          const t = a / steps;
          const depth = sign * radius * (1 - t) * (.03 * sin(24 * t) - .12 - .18 * crack * t);
          const x = ex + (pos[k*3] - ex) * t + axis.x * depth;
          const y = ey + (pos[k*3+1] - ey) * t + axis.y * depth;
          const z = ez + (pos[k*3+2] - ez) * t + axis.z * depth;
          const id = vertex(x, y, z, cos(q)*t, sin(q)*t, burn[k*4] * (.15 + .7 * t ** 4), 1 - .75 * crack, 1, phase);
          if (a && j) {
            if (side) quad(id - steps - 2, id - steps - 1, id, id - 1);
            else quad(id - 1, id, id - steps - 1, id - steps - 2);
          }
        }
      }
    }
  }

  // Endpoints are in metres, relative to the centre of the stone circle.
  log([-.356,.064,-.324], [.252,.047,-.291], .051,.90,1.10,3.8,.61);
  log([-.234,.044,.18], [.09,.056,.244], .055,1.15,.85,3.5,.30);
  log([.195,.061,.256], [.302,.047,.012], .055,.89,.63,2.4,-.23);
  log([-.303,.122,.189], [.010,.177,-.368], .067,1.288,1.09,2.8,.17);
  log([-.099,.248,-.015], [.414,.130,.132], .06875,1.09,1.035,3.1,-.14);
  log([-.022,.121,.392], [.157,.212,.201], .074,.64,.59,3.8,.36,true);

  // Loose black scales sink into the hotter wood below. Keeping each coal as
  // a small deformed polyhedron gives the ember bed actual parallax.
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const clinker = new THREE.IcosahedronGeometry(1, 1);
  for (let n = 0; n < 700; n++) {
    const crust = n % 4 !== 3;
    const pts = (crust ? clinker : ico).getAttribute('position');
    const a = TAU * rnd(), d = Math.sqrt(rnd()) * .493;
    const x = d * cos(a), z = d * sin(a);
    const strength = 1 - smooth(.16, .5,d);
    const r = crust ? .012 + (.019 + strength * .017) * rnd() ** 1.7 :
                      .006 + (.023 + strength * .018) * rnd() ** 2;
    const y = .007 + strength * .043 * rnd();
    const phase = TAU * rnd(), hot = (.5 + 1.35 * rnd()) * (.42 + .79 * strength);
    const rx = r * ((crust ? .85 : 1.1) + .65 * rnd()), rz = r * ((crust ? .89 : .65) + rnd() * .52);
    for (let j = 0; j < pts.count; ++j) {
      const px = pts.getX(j), py = pts.getY(j), pz = pts.getZ(j);
      const k = .94 + .22 * sin(4 * pz + 5 * px + 8 * py + phase);
      const sx = x + (px * cos(a) * rx + pz * sin(a) * rz) * k;
      const sz = z + (px * sin(a) * rx - pz * cos(a) * rz) * k;
      const sy = y + py * r * k * (crust ? .98 : .68);
      const id = crust
        ? vertex(sx,sy,sz,phase+px*.069+pz*.029,py*.054+pz*.048,(.38+.58*hot)*(1.-.26*py),
            .82,3,phase,px+.33*py,pz-.78*py)
        : vertex(sx,sy,sz,phase+px*.08,py*.1+pz*.06,hot*(.90-.53*py),1,2,phase);
      if (j % 3 === 2) indices.push(id - 2, id, id - 1);
    }
  }
  // Pieces broken from the lower two sticks sit against the unburned
  // ends, with smaller, cooler fragments gathered at the edge of each pile.
  const chunks = [
    [.113,.050,.251,.023],[.126,.074,.244,.017],[.158,.065,.247,.023],
    [.163,.090,.238,.016],[.192,.101,.242,.021],[.218,.104,.225,.016],
    [.186,.073,.279,.023],[.142,.055,.284,.017],[.163,.057,.295,.021],
    [.201,.055,.302,.017],[.119,.043,.322,.016],[.145,.048,.335,.021],
    [.185,.038,.341,.015],[.194,.047,.325,.013],[.211,.048,.353,.020],
    [.233,.066,.288,.019],[.246,.039,.316,.012],[.259,.052,.279,.023],
    [.273,.075,.254,.016],[.261,.096,.226,.018],[.243,.096,.193,.015],
    [-.117,.090,.239,.018],[-.161,.087,.216,.023],[-.178,.074,.235,.018],
    [-.210,.058,.235,.017],[-.223,.049,.210,.021],[-.236,.042,.239,.016],
    [-.242,.058,.257,.012],[-.269,.042,.234,.021],[-.201,.036,.275,.023],
  ];
  const pieces = new THREE.IcosahedronGeometry(1,2);
  const pts=pieces.getAttribute('position');
  for(const [x,y,z,r] of chunks){
    const a=TAU*rnd(), phase=TAU*rnd();
    const rx=r*(.89+.31*rnd()), ry=r*(.61+.28*rnd()), rz=r*(.71+.28*rnd());
    const hot=.8+.36*rnd();
    for(let j=0;j<pts.count;++j){
      const u=pts.getX(j), v=pts.getY(j), w=pts.getZ(j);
      // Faceted fractures with a buckled seam down into the hot core.
      const m=.91/max(abs(u),abs(v),abs(w),.65*(abs(u)+abs(v)+abs(w)));
      const p=u*m, q=v*m, t=w*m;
      const along=p+.33*q, across=t-.78*q;
      const tear=abs(along+.23*sin(4*across+phase)+.29*sin(phase));
      const k=1+.101*sin(5*p+7*q-4*t+phase)+.087*cos(11*t+3*p)-.19*(1-smooth(.01,.21,tear));
      const sx=x+(rx*p*cos(a)+rz*t*sin(a))*k;
      const sz=z+(rx*p*sin(a)-rz*t*cos(a))*k;
      const sy=y+ry*(q+.22*t-.11*p)*k;
      const id=vertex(sx,sy,sz,phase+.08*along,.074*across,hot*(1-.18*q),
        .56+.41*smooth(-.3,.94,q),3,phase,along,across);
      if(j%3===2)indices.push(id-2,id,id-1);
    }
  }
  pieces.dispose();
  ico.dispose();
  clinker.dispose();

  // A continuous low bed fills the interstices without a glow decal on the
  // stones outside of the pit.
  const spokes = 80;
  for (let j = 0; j <= spokes; ++j) {
    const a = j / spokes * TAU;
    for (let k = 0; k <= 18; k++) {
      const d = k / 18 * (.483 + .012 * sin(12 * a) + .014 * sin(5 * a));
      const x = cos(a) * d, z = -sin(a) * d;
      const t = smooth(.495,.20,d);
      const id = vertex(x,.004 + .014*t*rnd(),z,x*4,z*4,t*(.95 + .75*rnd()),.32,2,a);
      if (j && k) quad(id-20,id-19,id,id-1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('burn',new THREE.Float32BufferAttribute(burn,4));
  geo.setAttribute('tileCoord',new THREE.Float32BufferAttribute(scale,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const woodVS = `
attribute vec4 burn;
attribute vec2 tileCoord;
varying vec4 vBurn;
varying vec2 vUV, vTile;
varying vec3 vPos, vNormal;
void main(){
  vBurn = burn;
  vUV = uv;
  vTile = tileCoord;
  vPos = position;
  vNormal = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`;

// Linear HDR output. Deep grooves are cool; their fragile edges and the
// exposed coal underneath radiate heat long after the flame has moved on.
const woodFS = `
uniform sampler2D bark;
uniform float time, daylight, dusk;
uniform float fuel, wet, flash, storm, boltX;
uniform float pack, melt, moonPower;
const vec3 coalAnchor = vec3(${coalAnchor.join(',')});
uniform vec3 sunDir;
uniform vec2 range;
varying vec4 vBurn;
varying vec2 vUV, vTile;
varying vec3 vPos, vNormal;

float sampleWood(vec2 p) {
  return clamp((texture2D(bark,p).g - range.x) * range.y, 0., 1.65);
}
void main() {
  vec3 n = normalize(vNormal);
  float phase = vBurn.w;
  vec2 tex = vUV;
  bool endgrain = vBurn.z > .5 && vBurn.z < 1.5;
  bool coal = vBurn.z > 1.5;
  if (endgrain) tex = tex*.16 + phase;
  float wood = sampleWood(tex);
  float micro = sampleWood(tex*vec2(1.7,3.8) + .27);
  float split = smoothstep(.045,.31,wood);
  float rough = wood*(.8 + .34*micro);
  if (endgrain) {
    float rings = sin(167.*(length(vUV)+.017*micro));
    rough *= .61 + .22*rings;
  }

  float flow = 1. + .088*sin(10.3*time) + .052*sin(17.3*time+.57) + .036*sin(23.41*time+2.86);
  flow *= fuel*fuel;
  vec3 toFire = vec3(.022*sin(time*4.),.409,.049) - vPos;
  float dist2 = dot(toFire,toFire);
  float light = max(0.,dot(n,normalize(toFire)));
  float rim = pow(1.-max(0.,dot(n,normalize(cameraPosition - vPos))),3.);
  float night = max(0., 1.-daylight-dusk);
  vec3 sky = vec3(.021,.036,.068)*night + vec3(.207,.179,.217)*dusk
           + vec3(.46,.555,.73)*daylight;
  sky *= .44 + max(0.,n.y);
  float incidence = dot(n,sunDir);
  vec3 sun = vec3(1.51,1.35,1.16)*daylight*max(0.,incidence);
  // At twilight, the bright sky above the horizon also lights upward facets.
  sun += vec3(.45,.19,.076)*dusk*max(0.,.69*incidence + .66*n.y);
  sun *= 1.-.98*storm;
  sky *= mix(vec3(1.),vec3(.11,.18,.27),storm);
  vec3 cold = normalize(vec3(boltX*flash,.43,-1.));
  float zenith = max(0.,dot(n,cold));
  sky += vec3(.37,.56,.95)*flash*(.42+1.6*zenith);
  vec3 fire = vec3(1.,.207,.042) * light * flow * .56 / (.1+dist2);
  float ao = vBurn.y*smoothstep(-.009,.052,vPos.y);
  // Warm scattered light from the flame above the front log. The broad
  // source still reaches the tops of flakes facing away from the core.
  float scatter = .17 + .87*smoothstep(.04,.31,vPos.z);
  float wrap = smoothstep(-.4,.95,n.y - .24*n.x + .21*n.z);
  vec3 bounce = vec3(1.,.317,.125) * scatter * (.29 + .99*wrap) * flow;
  vec3 ash = (sky + fire + sun + bounce) * (.036 + .204*rough*rough) * ao;
  ash += rim * vec3(1.,.35,.105)*light*.12*split*flow;

  float pulse = .944 + .11*sin(1.7*time+phase+vPos.x*12.+vPos.z*15.)
                     + .046*sin(4.5*time+phase*2.);
  // The porous bed stays hot longer than the exposed tops. In the last
  // seconds the front retreats along the grain to the sheltered crack.
  vec3 delta = vPos-coalAnchor;
  float exposure = clamp(.67*length(delta)+.11*n.y+.13*micro+.07*sin(phase),.0,.62);
  // The upper faces cool first. As heat returns, it has to spread from
  // the ember bed before the wet outer logs can radiate again.
  float upper = smoothstep(.1,.26,vPos.y);
  float away = smoothstep(.075,.40,length(delta));
  float chill = .15*upper+.10*away;
  float bank = smoothstep(.01+.48*exposure+chill,min(.985,.42+.90*exposure+chill),fuel);
  float heat = max(0.,vBurn.x * pulse);
  vec3 seamLight = vec3(0.);
  float fracture = 0.;
  float exposed = pow(smoothstep(.04,.40,wood),3.) * (.34+1.12*micro);
  if (!coal && !endgrain) {
    vec2 grid = vTile + .031 * vec2(micro-.5,wood-.5);
    float row = floor(grid.y);
    bool flaked = vBurn.z < -.5;
    float span = flaked ? 2.+mod(2.*row,3.) : 1.;
    grid.x = (grid.x + row*.28 + .20*sin(row*3.))/span;
    vec2 margin = .5-abs(fract(grid)-.5);
    margin.x *= span;
    float edge = min(margin.x, margin.y);
    float plate = smoothstep(.043,.131,edge + .025*micro);
    fracture = (1.-plate)*(.32+.68*smoothstep(.03,.13,margin.x));
    // Fine glowing lips on the inner walls, separated by black carbon.
    float fissure = 1.-smoothstep(.008,.045,margin.x);
    float open = smoothstep(.08,.58,wood + .46*micro - .28);
    float pocket = smoothstep(.02,.95, .5+.5*sin(6.1*grid.y+phase+grid.x*.8));
    float glow = fissure * open * (.14 + .86*pocket) * pulse;
    seamLight = glow * vec3(1.34,.083,.002) * (.36 + .64*smoothstep(.03,.54,heat));
    float check = smoothstep(.15,.55,heat);
    exposed = mix(exposed, (.28+.41*micro+.43*wood)*plate, check);
    ash *= mix(.07,.88,plate);
    if (flaked) {
      // Split fibres track the grain, which curls along the underside.
      float fibre = sampleWood(vec2(.39*tex.x,2.77*tex.y)+vec2(.13,.41));
      ash *= .47+1.12*smoothstep(.04,.77,fibre+.09*micro);
      float under = 1.-smoothstep(-.22,.47,vBurn.z+2.);
      float pocket = smoothstep(.19,.88,.5+.5*sin(vTile.x*2.68+floor(grid.y+.5)*3.72+.57*wood));
      float lip = 1.-smoothstep(.013,.106,abs(fract(grid.y)-.126));
      seamLight += vec3(2.4,.51,.032) * pulse*under*lip*pocket * (.41+.8*fibre);
    }
    heat = heat * (.9+.19*fract(sin(dot(floor(grid),vec2(2.49,49.12)))*826.917));
  }
  if (coal) {
    exposed = (.21 + .45*smoothstep(.15,.55,wood))*(.48+.68*micro);
    heat = min(1.38, max(0.,heat - .22));
    if (vBurn.z > 2.5) {
      // Only a few branching cracks penetrate the insulating carbon crust.
      vec2 c = vTile + .082*vec2(wood-.43,micro-.57);
      float tear = c.x+.23*sin(4.*c.y+phase)+.29*sin(phase);
      float fork = c.y+.34*cos(phase)+.29*c.x+.072*sin(9.*c.x-phase);
      float gap = min(abs(tear),abs(fork)+max(0.,-.19-tear));
      float crack = 1.-smoothstep(.012,.112,gap);
      float edge = 1.-smoothstep(.03,.24,gap);
      float flake = smoothstep(.54,.91,.72*wood+.36*micro);
      exposed = .004+.21*crack;
      ash *= .134 + .252*flake;
      ash += vec3(.022,.019,.016) * flake * smoothstep(.18,.84,micro) * (.44+.56*n.y);
      ash += vec3(.034,.009,.005) * heat * (.41+.67*wood) * (.34+.74*abs(n.y)) * bank;
      seamLight = vec3(.56,.014,.0005) * heat * (.72*crack+.17*edge) * (.56+.83*micro);
    }
  }
  float ember = exposed * pow(heat,3.25);
  vec3 hot = vec3(1.18,.042,.001)*ember;
  hot += vec3(.65,.164,.001)*ember*ember;
  if (vBurn.z > 2.5) hot *= vec3(.56,.12,.02);
  if(wet>.0){
    // Thin films catch the skylight between the absorbent ash flakes.
    float water = wet*smoothstep(-.30,.88,n.y+.42*micro)*(.35+.65*split);
    vec3 reflection = reflect(normalize(vPos-cameraPosition),n);
    float glint = pow(max(.0,dot(reflection,cold)),24.);
    ash *= 1.-.41*water;
    ash += water*vec3(.22,.37,.57)*(.035+.55*glint)*(.23+.53*daylight+1.8*flash);
  }
  vec3 radiance = ash + (hot + seamLight)*bank;
  if(fuel<.6){
    float breath = .81+.17*sin(2.4*time)+.10*sin(4.73*time+.3)+.04*sin(8.7*time);
    // Follow the grain down in the cradle. Orange light grazes the
    // inward facing carbon around the fracture, below the upper stack.
    float along = dot(delta,vec3(.98,.036,.194));
    vec2 across = vec2(delta.y-.037*delta.x,delta.z-.198*delta.x);
    across += vec2(.0031*sin(207.*along)+.003*micro,.0041*cos(108.*along)+.003*wood);
    float r2 = dot(across,across)*2990. + along*along*697.;
    vec3 wick = delta-vec3(.024,.032,-.034);
    float receive=max(0.,dot(n,-normalize(wick)));
    float contact=exp(-dot(wick,wick)*66.)*(.09+.91*receive)*(.18+.82*split);
    radiance+=vec3(.12,.012,.0006)*contact*breath*(1.-smoothstep(.21,.6,fuel));
    float glow = (1.-smoothstep(.15,.6,fuel))*breath;
    float core = exp(-r2/(.48+.53*breath))*(.06+1.71*micro+.37*wood)*(.53+1.96*fracture);
    float spark = core*glow;
    radiance += vec3(1.52,.083,.001)*spark+vec3(.96,.27,.005)*spark*spark;
    radiance += vec3(.32,.022,.001)*glow*exp(-r2*.22)*(.15+.94*rough);
  }
  if(pack>.0){
    // Wet snow can stick on the upwind, outer ends. The central coals
    // and cracks stay hot enough to clear even the sheltered pockets.
    float reach=length(vPos.xz)+.036*sin(58.*vPos.z+19.*vPos.x);
    float cold=smoothstep(.19,.42,reach-.08*fuel);
    float edge=clamp(n.y-.20*vBurn.x-.31*fuel+.22*micro,0.,1.);
    float cap=smoothstep(1.48,1.86,cold+.74*edge+.50*pack-.53*melt+.095*wood);
    vec3 powder=(.43*sky+.44*sun+night*moonPower*vec3(.012,.036,.061));
    powder+=flow*vec3(.88,.31,.053)*(.15+.65*light);
    radiance=mix(radiance,powder*(.68+.46*rough),cap*pack*(coal?.44:1.));
  }
  gl_FragColor = vec4(radiance,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export async function createLogs(scene,light = {
  sunDir:{value:new THREE.Vector3(-.444,.054,-.895).normalize()},
  daylight:{value:0},
  dusk:{value:1},
}) {
  const texture = await new THREE.TextureLoader().loadAsync(import.meta.env.BASE_URL + 'textures/char.webp');
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  const relief = reliefMap(texture);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      wet: {value:0}, storm: {value:0}, flash: {value:0}, boltX: {value:0},
      ...light,
      fuel: light.heat ?? {value:1},
      bark: {value:texture},
      range: {value:relief.range},
      time: {value:0},
    },
    vertexShader: woodVS,
    fragmentShader: woodFS,
  });
  const logs = new THREE.Mesh(timberGeometry(relief.sample),material);
  logs.name = 'Campfire · logs and embers';
  logs.castShadow = true;
  scene.add(logs);
  return { update(t) { material.uniforms.time.value = t; } };
}

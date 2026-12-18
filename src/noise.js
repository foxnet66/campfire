export const clamp=t=>Math.max(0,Math.min(1,t))
// A deterministic, periodic noise lattice. Folds have different wavelengths
// along the bedding plane and across it, unlike isotropic height noise.
const lerp=(a,b,t)=>a+(b-a)*t
const hash=new Float32Array(65536)
let seed=13021988
for(let i=0;i<hash.length;i++)hash[i]=(seed=(Math.imul(seed,1664525)+1013904223)|0)/2147483648
export function n(x,z){
  const u=Math.floor(x),v=Math.floor(z),a=x-u,b=z-v
  const i=u&255,j=(u+1)&255,k=(v&255)<<8,l=((v+1)&255)<<8
  const s=a*a*(3-2*a)
  return lerp(lerp(hash[k+i],hash[k+j],s),lerp(hash[l+i],hash[l+j],s),b*b*(3-2*b))
}
export function crease(x,z){
  let h=0,amp=1
  for(let j=0;j<6;j++){
    h+=amp*(.34-Math.abs(n(x,z)))
    const p=x
    x=x*2.08+z*.37+31
    z=z*2.08-p*.37
    amp*=.49
  }
  return h
}

import * as T from 'three'

// One 25³ colour volume, sampled at the centres of its texels. As in
// Barovia, work in display space and protect warm light in a cool grade.
export function winterLUT(){
  const n=25,data=new Uint8Array(n**3*4)
  const {smoothstep,clamp}=T.MathUtils
  let i=0
  for(let b=0;b<n;b++)for(let g=0;g<n;g++)for(let r=0;r<n;r++){
    const c=[r/24,g/24,b/24]
    const l=.26*c[0]+.65*c[1]+.09*c[2]
    const blue=smoothstep(l,.01,.28)*(1-smoothstep(l,.55,1))
    const warm=smoothstep(c[0]-c[2],.067,.36)*smoothstep(c[0]-c[1],.015,.15)
    const midtones=4*l*(1-l)
    const shadow=smoothstep(l,0,.065)*(1-smoothstep(l,.19,.52))
    const rgb=[-.041*blue+.009*shadow,.012*blue+.018*shadow,.056*blue+.032*shadow]
    for(let k=0;k<3;k++){
      const winter=l+.85*(c[k]-l)+rgb[k]+midtones*(.025+.055*(l-.42))
      data[i++]=Math.round(255*clamp(winter+(c[k]-winter)*warm,0,1))
    }
    data[i++]=255
  }
  const lut=new T.Data3DTexture(data,n,n,n)
  lut.minFilter=lut.magFilter=T.LinearFilter
  lut.needsUpdate=true
  return lut
}

import {execFileSync} from 'node:child_process'
import {DURATION} from '../src/score.js'
// Bake one stereo master for both Web Audio and the film. Keep the 5s/3s
// quarter-sine envelope on Rubato, letting the fire bridge the musical rests.
execFileSync('ffmpeg',[
  '-v','error','-y','-i','audio/Rubato晨光.mp3','-i','audio/ambience.mp3',
  '-filter_complex',[
    '[0:a]volume=.65,afade=t=in:d=5:curve=qsin,afade=t=out:st='+(DURATION-3)+':d=3:curve=qsin[score]',
    '[1:a][score]amix=inputs=2:normalize=0,alimiter=limit=0.89:attack=4:release=110:level=false:latency=true,apad,atrim=end='+DURATION+'[mix]'
  ].join(';'),'-map','[mix]','-map_metadata','-1',
  '-metadata','title=Rubato晨光','-metadata','artist=smartpolyphony410','-vn','-ar','48000','-c:a','libmp3lame','-b:a','224k','audio/campfire.mp3'
],{stdio:'inherit'})

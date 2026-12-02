const fs = require('fs');
const s = fs.readFileSync('game/index.html', 'utf8');
const need = ['sfxGlockWAV','sfxFlameWAV','const SFXD=','function sfxFor','function updateFlameAudio',
  "flame:{name:'Flamethrower'", "'flame','rpg'", 'vmFlame.visible', 'spawnFlames(o,base,3)', 'updateFlames(dt);',
  'updateFlameAudio();', 'FLAMES.length=0', 'maxD||120', 'noTracer', 'sfxHit()', 'sfxWhoosh()',
  'fireSample(\'sfxBoomWAV\'', "name:'Glock'", '128000', 'Glock', 'preloadSfx()'];
const miss = need.filter(t => !s.includes(t));
console.log(miss.length ? 'MISSING: ' + miss.join(' | ') : 'ALL PRESENT');
const stale = ['sfxRifle(', 'sfxShotgun(', 'sfxMinigun', 'loadRifleShot', 'rifleBuf', 'sfxRifle()'];
const st = stale.filter(t => s.includes(t));
console.log(st.length ? 'STALE: ' + st.join(' | ') : 'NO STALE REFS');
console.log('bytes', s.length);

/* make-rig-preview.mjs — generates build_assets/rig-preview.html: a first-person rig preview
   that loads the REAL embedded GLBs from game/index.html and applies the REAL RIG_DEF fit math,
   so screenshots show exactly what the game renders. URL params: ?w=knife&y=<m>&z=<m>&rot=<deg>&junk=<n>&idle=<0|1> */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const D = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(D, '..', 'game', 'index.html'), 'utf8');

// inline the vendored three.js r128 + the game's inlined GLTFLoader (r128)
const THREES = '<script>' + readFileSync(join(D, '..', 'node_modules', 'three', 'build', 'three.min.js'), 'utf8') + '</script>';
{ const s = readFileSync(join(D, '..', 'game', 'index.html'), 'utf8');
  const i = s.indexOf("GLTFLoader (three r128");
  const s0 = s.lastIndexOf('<script>', i), s1 = s.indexOf('</script>', i);
  var GLOADER = s.slice(s0, s1 + 9); }

// extract GLB data tags
const GLB_IDS = ['knifeGLB', 'sgGLB', 'rpgGLB', 'mp7GLB'];
const gb = {};
for (const id of GLB_IDS) {
  const m = html.match(new RegExp('<script type="application/octet-stream" id="' + id + '">([A-Za-z0-9+/=]+)</script>'));
  if (!m) throw new Error(id + ' not found');
  gb[id] = `<script type="application/octet-stream" id="${id}">${m[1]}</script>`;
}

const RIG_DEF = {
  knife: { fitRotY: Math.PI, fitPos: [0, 0, 0], splitClip: 'anims', idle: [0, 1.35], attack: [1.36, 4.833], attackSp: 2.8, hitT: 2.15 },
  sg: { fitRotY: Math.PI, fitPos: [0, -0.216, 0], muzScene: [-0.06, 0.15, 0.87] },
  rpg: { fitRotY: Math.PI, fitPos: [-0.09, -1.54, -0.03], muzScene: [-0.09, 1.44, 0.96] },
  mp7: { fitRotY: Math.PI, fitPos: [0.121, -1.518, 0.014], muzScene: [-0.06, 1.5, 0.85] } };

const page = `<!doctype html><meta charset="utf-8"><title>rig preview</title>
<style>body{margin:0;background:#111;overflow:hidden}#hud{position:fixed;left:10px;top:10px;color:#fff;font:14px monospace;text-shadow:0 0 4px #000;z-index:9}
#dot{position:fixed;left:50%;top:50%;width:6px;height:6px;margin:-3px;background:#f44;border-radius:50%;z-index:9}</style>
${THREES}
${GLOADER}
${GLB_IDS.map(id => gb[id]).join('\n')}
<div id="hud"></div><div id="dot"></div>
<script>
const qp=new URLSearchParams(location.search),W=qp.get('w')||'knife';
const DEF=${JSON.stringify(RIG_DEF)}[W];if(!DEF){document.body.innerHTML='?w=knife|sg|rpg|mp7';throw 0;}
const yF=parseFloat(qp.get('y')),zF=parseFloat(qp.get('z')),rotF=qp.get('rot'),junk=parseFloat(qp.get('junk')||'60'),sF=parseFloat(qp.get('s')||'1');
const fitPos=[yF!==undefined&&!isNaN(yF)?(qp.get('x')?parseFloat(qp.get('x')):DEF.fitPos[0]):DEF.fitPos[0],yF!==undefined&&!isNaN(yF)?yF:DEF.fitPos[1],zF!==undefined&&!isNaN(zF)?zF:DEF.fitPos[2]];
const rot=rotF!==null?parseFloat(rotF)*Math.PI/180:DEF.fitRotY;
const showIdle=qp.get('idle')!=='0';
document.getElementById('hud').textContent=W+'  fitPos=['+fitPos.join(', ')+']  rotY='+(rot/Math.PI*180).toFixed(0)+'deg  junk>'+junk+'  s='+sF;
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.setSize(innerWidth,innerHeight);document.body.appendChild(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0x30404e);
const cam=new THREE.PerspectiveCamera(75,innerWidth/innerHeight,.08,200);scene.add(cam);cam.rotation.order='YXZ';
scene.add(new THREE.HemisphereLight(0xcfe3ff,0x6b5a45,.9));
const sun=new THREE.DirectionalLight(0xfff0d0,1.8);sun.position.set(.8,1.4,.6);scene.add(sun);
const fit=new THREE.Group();fit.matrixAutoUpdate=false;
const M=new THREE.Matrix4().makeRotationY(rot);const SM=new THREE.Matrix4().makeScale(sF,sF,sF);M.multiply(SM);M.setPosition(fitPos[0],fitPos[1],fitPos[2]);
fit.matrix.copy(M);scene.add(fit);
const s=atob(document.getElementById(W+'GLB').textContent.trim()),u=new Uint8Array(s.length);
for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);
new THREE.GLTFLoader().parse(u.buffer,'',gltf=>{
  const root=gltf.scene;root.traverse(o=>{o.frustumCulled=false;if(/Viewer_Cube|interaction|center_of_mass/i.test(o.name||''))o.visible=false;});
  root.updateMatrixWorld(true);
  root.traverse(o=>{if(!o.isSkinnedMesh||!o.geometry||!o.geometry.attributes.position)return;
    const g=o.geometry,st2=Math.max(1,Math.floor(g.attributes.position.count/400)),sv=new THREE.Vector3(),ww=new THREE.Vector3(),bb=new THREE.Box3();
    for(let i=0;i<g.attributes.position.count;i+=st2){o.boneTransform(i,sv);ww.copy(sv).applyMatrix4(o.matrixWorld);bb.expandByPoint(ww);}
    const mx=bb.isEmpty()?0:Math.max(Math.abs(bb.min.x),Math.abs(bb.min.y),Math.abs(bb.min.z),Math.abs(bb.max.x),Math.abs(bb.max.y),Math.abs(bb.max.z));
    o._bnd=mx;if(mx>junk){o.visible=false;console.warn('HID',o.name,mx.toFixed(1));}});
  fit.add(root);
  const names=[];root.traverse(o=>{if(o.isSkinnedMesh)names.push(o.name+'@'+o._bnd.toFixed(1));});
  document.getElementById('hud').textContent+='  |  skinned: '+(names.join(', ')||'none');
  // live debug: wrist + knife bone world positions & live skinned bounds (after mixer)
  const probe={};['L_wrist_04','R_wrist_027','L_palm_016','R_palm_040','knife','root_01'].forEach(n=>{const o=root.getObjectByName(n);if(o)probe[n]=o;});
  setInterval(()=>{
    mixer.update(0);
    root.updateMatrixWorld(true);
    const parts=[];
    for(const n in probe){const v=new THREE.Vector3();probe[n].getWorldPosition(v);parts.push(n+': '+v.x.toFixed(1)+','+v.y.toFixed(1)+','+v.z.toFixed(1));}
    const bb=new THREE.Box3();
    root.updateMatrixWorld(true);
    root.traverse(o=>{if(!o.isSkinnedMesh||!o.geometry||!o.geometry.attributes.position)return;
      const g=o.geometry,st2=Math.max(1,Math.floor(g.attributes.position.count/200)),sv=new THREE.Vector3(),ww=new THREE.Vector3();
      for(let i=0;i<g.attributes.position.count;i+=st2){o.boneTransform(i,sv);ww.copy(sv).applyMatrix4(o.matrixWorld);bb.expandByPoint(ww);}});
    parts.push('LIVEbounds '+(bb.isEmpty()?'-':(bb.min.x.toFixed(1)+','+bb.min.y.toFixed(1)+','+bb.min.z.toFixed(1)+' .. '+bb.max.x.toFixed(1)+','+bb.max.y.toFixed(1)+','+bb.max.z.toFixed(1))));
    document.getElementById('hud2').textContent=parts.join('  |  ');
  },600);
  const h2=document.createElement('div');h2.id='hud2';h2.style.cssText='position:fixed;left:10px;bottom:10px;color:#fff;font:13px monospace;text-shadow:0 0 4px #000;z-index:9';document.body.appendChild(h2);
  const mixer=new THREE.AnimationMixer(root);
  const single=DEF.splitClip&&gltf.animations.length===1?gltf.animations[0]:null;
  if(single){const c=gltf.animations[0];
    const idleAct=mixer.clipAction(c);idleAct.play();
    Object.defineProperty(idleAct,'_r',{value:{s:DEF.idle[0],e:DEF.idle[1]},configurable:true});
    setInterval(()=>{const t=idleAct.time;const L=DEF.idle[1]-DEF.idle[0];
      if(t<DEF.idle[0]||t>DEF.idle[1])idleAct.time=DEF.idle[0]+((t-DEF.idle[0])%L);}
    ,40);
  } else {
    const want=new RegExp(qp.get('clip')||'idle','i');
    const c=gltf.animations.find(a=>want.test(a.name))||gltf.animations[0];
    const act=mixer.clipAction(c);act.play();
    document.getElementById('hud').textContent+='  |  clip: '+c.name;
  }
});
function frame(){requestAnimationFrame(frame);renderer.render(scene,cam);}
frame();
</script>`;
mkdirSync(join(D, '..', 'build_assets'), { recursive: true });
writeFileSync(join(D, '..', 'build_assets', 'rig-preview.html'), page);
console.log('written build_assets/rig-preview.html, three bytes:', THREES.length);

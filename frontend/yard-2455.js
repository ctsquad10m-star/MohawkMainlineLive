import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js';
import { createLocomotiveLayer } from './p42-preview.js?v=yard-shared';

// West approach to the engine shop, on OpenStreetMap way 90869451.
const trackEnds = [[-75.2167333, 43.1033807], [-75.2171067, 43.10347187]];
export const yardPosition = trackEnds[0].map((value, i) => (value + trackEnds[1][i]) / 2);
const bearing = Math.atan2(
  (trackEnds[1][0] - trackEnds[0][0]) * Math.cos(yardPosition[1] * Math.PI / 180),
  trackEnds[1][1] - trackEnds[0][1],
) * 180 / Math.PI;

function build2455() {
  // Local metres. The short hood points along +Y.
  const group = new THREE.Group();
  const paint = new Map();
  const green = '#214b3b', lightGreen = '#467360', darker = '#173b31';
  const iron = '#202428', black = '#121619', silver = '#c0c9c1', white = '#eceeea';
  const yellow = '#ffc222', glass = '#283f43', rubber = '#252e2e', rust = '#755c45';
  function part(geometry, color, x = 0, y = 0, z = 0) {
    if (!paint.has(color)) paint.set(color, new THREE.MeshStandardMaterial({
      color, roughness: .67, metalness: .16, side: THREE.DoubleSide,
    }));
    const mesh = new THREE.Mesh(geometry, paint.get(color));
    mesh.position.set(x,y,z);
    group.add(mesh);
    return mesh;
  }
  const box = (w,l,h,x,y,z,c) => part(new THREE.BoxGeometry(w,l,h),c,x,y,z);
  function rod(a,b,r,color, radiusEnd = r) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const vector = end.clone().sub(start);
    const mid = start.clone().lerp(end,.5);
    const mesh = part(new THREE.CylinderGeometry(radiusEnd,r,vector.length(),8),color,...mid.toArray());
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), vector.normalize());
  }
  function artwork(width,height,x,y,z,rotation,draw, doubleSided = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.round(512 * height / width);
    draw(canvas.getContext('2d'), canvas.width, canvas.height);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width,height),
      new THREE.MeshStandardMaterial({ map, alphaTest: .5, roughness: .58,
        side: doubleSided ? THREE.DoubleSide : THREE.FrontSide }));
    mesh.position.set(x,y,z);
    mesh.rotation.set(...rotation);
    group.add(mesh);
  }
  function stripes(ctx,w,h,base,accent,rise) {
    ctx.fillStyle = base;
    ctx.fillRect(0,0,w,h);
    ctx.fillStyle = accent;
    for(let x=-w;x<w*2;x+=w*.40){
      ctx.beginPath();
      ctx.moveTo(x,0);ctx.lineTo(x+w*.17,0);
      ctx.lineTo(x+w*.17+rise,h);ctx.lineTo(x+rise,h);
      ctx.closePath();ctx.fill();
    }
  }
  const front = [Math.PI/2,Math.PI,0];
  const sideRotation = side => [Math.PI/2,0,side*Math.PI/2,'ZYX'];
  box(3.07,18.32,.36,0,0,1.36,iron);
  box(2.68,16.6,.40,0,-.2,1.02,black);
  box(2.16,6.5,.83,0,-.40,.75,iron);
  box(1.95,11.70,2.62,0,-2.47,2.84,green);
  box(1.97,11.73,.32,0,-2.47,3.77,lightGreen);
  box(1.76,11.77,.19,0,-2.47,4.23,darker);
  box(2.87,2.37,2.53,0,4.58,2.84,green);
  box(2.95,2.45,.17,0,4.58,4.19,darker);
  box(2.57,2.44,.19,0,4.58,4.34,darker);
  box(2.15,2.47,.13,0,4.58,4.48,green);
  box(1.93,2.75,1.94,0,7.11,2.49,green);
  box(1.75,2.79,.14,0,7.11,3.53,lightGreen);
  artwork(1.93,2.02,0,8.491,2.54,front,(ctx,w,h)=>stripes(ctx,w,h,green,white,-w*.76));
  for(const side of [-1,1]){
    artwork(1.16,.84,side*1.438,4.69,3.52,sideRotation(side),(ctx,w,h)=>{
      ctx.fillStyle=green;ctx.fillRect(0,0,w,h);
      ctx.fillStyle=silver;ctx.fillRect(0,0,w,h);
      ctx.fillStyle=glass;ctx.fillRect(17,17,w-34,h-34);
      ctx.fillStyle=rubber;ctx.fillRect(w*.49,16,12,h-32);
    });
    artwork(1.05,.68,side*1.439,4.68,2.61,sideRotation(side),(ctx,w,h)=>{
      ctx.fillStyle=green;ctx.fillRect(0,0,w,h);
      ctx.fillStyle=white;ctx.textAlign='center';ctx.font='bold 142px sans-serif';
      ctx.fillText('MHWA',w/2,h*.45);ctx.fillText('2455',w/2,h*.91);
    });
    box(.028,11.62,.09,side*.983,-2.48,2.43,white);
    box(.029,2.75,.09,side*.972,7.11,2.43,white);
    box(.030,2.37,.09,side*1.438,4.58,2.43,white);
    for(let i=0;i<10;i++){
      const y=-7.89+i*.98;
      box(.022,.90,1.16,side*.987,y,2.30,i%3===0?darker:green);
      box(.025,.032,.94,side*1.001,y-.45,2.28,darker);
      box(.049,.15,.044,side*1.019,y+.29,2.27,silver);
      if(i<4) for(let vent=0;vent<8;vent++){
        box(.039,.65,.032,side*1.004,y,3.00+vent*.10,vent%2===0?black:lightGreen);
      }
    }
    for(let y=-8.5;y<9;y+=1.05){
      box(.013,.39,.145,side*1.542,y,1.37,yellow);
    }
    for(const y of [-8.6,-6,-3.6,-1.1,1.6,3.3,6,8.65]){
      rod([side*1.43,y,1.54],[side*1.43,y,2.53],.029,iron);
    }
    rod([side*1.43,-8.6,2.53],[side*1.43,3.3,2.53],.039,yellow);
    rod([side*1.43,6,2.53],[side*1.43,8.65,2.53],.039,yellow);
    rod([side*1.43,8.65,2.53],[side*1.48,9,1.17],.039,yellow);
    rod([side*1.5,9,1.17],[side*1.5,9,.47],.035,yellow);
    for(const z of [.47,.72,.98]) box(.46,.37,.055,side*1.29,8.87,z,z===.47?yellow:iron);
    for(const truck of [-5.9,5.9]){
      box(.48,2.69,.39,side*.91,truck,.63,iron);
      for(const axle of [truck-.93,truck+.93]){
        rod([side*.52,axle,.53],[side*.86,axle,.53],.52,black);
        rod([side*.86,axle,.53],[side*.94,axle,.53],.45,iron);
        rod([side*.94,axle,.53],[side*1.05,axle,.53],.17,silver);
        box(.19,.36,.23,side*1.02,axle,.83,iron);
      }
    }
    box(.68,.075,.44,side*.66,5.80,3.62,silver);
    box(.61,.083,.36,side*.66,5.813,3.62,glass);
    artwork(.83,.28,side*.68,5.82,3.98,front,(ctx,w,h)=>{
      ctx.fillStyle=black;ctx.fillRect(0,0,w,h);
      ctx.fillStyle=white;ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold 139px sans-serif';ctx.fillText('2455',w/2,h/2);
    });
    for(const x of [.42,.66,.9]) rod([side*x,5.80,4.24],[side*x,5.85,4.24],.074,silver);
    rod([side*1.02,9.18,1.25],[side*1.02,9.25,1.25],.135,white);
  }
  for(const z of [3.97,4.22]){
    rod([0,5.80,z],[0,5.96,z],.136,iron);
    rod([0,5.96,z],[0,5.98,z],.10,white);
  }
  box(2.62,.17,.26,0,9.10,1.06,black);
  artwork(2.85,.80,0,9.211,.66,front,(ctx,w,h)=>{
    ctx.beginPath();
    ctx.moveTo(0,0);ctx.lineTo(w*.27,0);ctx.lineTo(w*.37,h*.36);
    ctx.lineTo(w*.63,h*.36);ctx.lineTo(w*.73,0);ctx.lineTo(w,0);
    ctx.lineTo(w*.98,h*.86);ctx.lineTo(w*.5,h);ctx.lineTo(w*.02,h*.86);
    ctx.closePath();ctx.clip();
    for (const mirror of [false,true]) {
      ctx.save();
      if (mirror) { ctx.translate(w,0);ctx.scale(-1,1); }
      ctx.beginPath();ctx.rect(0,0,w/2,h);ctx.clip();
      stripes(ctx,w,h,black,yellow,w*.37);
      ctx.restore();
    }
  });
  box(.42,.40,.28,0,9.32,.77,rust);
  box(.52,.16,.31,0,9.56,.76,rust);
  box(.39,.30,.26,0,-9.26,.77,rust);
  box(1.10,.57,.26,0,-1.22,4.39,iron);
  for(const y of [-7.3,-6.62,-5.94]){
    rod([0,y,4.32],[0,y,4.39],.29,black);
    for(let slat=-3;slat<=3;slat++) box(.43,.022,.028,0,y+slat*.066,4.40,silver);
  }
  rod([0,4.23,4.56],[0,4.68,4.56],.04,iron,.12);
  for (let y = -13; y <= 13; y += .58) box(2.4,.19,.10,0,y,-.03,'#604e3b');
  for (const x of [-.718,.718]) {
    box(.14,26,.065,x,0,.024,'#51433c');
    box(.064,26,.058,x,0,.082,'#969794');
  }
  group.position.z = .025;
  return group;
}

export function createYard2455Layer(shouldRender) {
  return createLocomotiveLayer({
    id: 'utica-yard-2455', initialTrain: { position: yardPosition, bearing }, buildModel: build2455,
    minZoom: 17.5, shouldRender,
  });
}

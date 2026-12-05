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
  function sectionHull(sections, color) {
    const vertices = sections.flatMap(([y, outline]) => outline.map(([x, z]) => [x, y, z]));
    const corners = sections[0][1].length;
    const indices = [];
    for (let i = 1; i < corners - 1; i++) {
      indices.push(0, i, i + 1);
      const end = vertices.length - corners;
      indices.push(end, end + i + 1, end + i);
    }
    for (let station = 1; station < sections.length; station++) {
      for (let i = 0; i < corners; i++) {
        const a = (station - 1) * corners + i;
        const b = (station - 1) * corners + (i + 1) % corners;
        indices.push(a, a + corners, b + corners, a, b + corners, b);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices.flat(), 3));
    geometry.setIndex(indices);
    const faceted = geometry.toNonIndexed();
    geometry.dispose();
    faceted.computeVertexNormals();
    return part(faceted,color);
  }
  const hoodSection = (width, low, top, bevel) => [
    [-width,low],[width,low],[width,top-bevel],[width-bevel,top],
    [-width+bevel,top],[-width,top-bevel],
  ];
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
  // The C430 used a 63 ft 1 in coupled length, 40 in wheels and B-B trucks.
  box(3.07,18.32,.36,0,0,1.36,iron);
  box(2.68,16.6,.40,0,-.2,1.02,black);
  box(2.16,6.5,.83,0,-.40,.75,iron);
  sectionHull([[-8.32,hoodSection(.97,1.54,4.49,.18)],
    [3.40,hoodSection(.97,1.54,4.49,.18)]],green);
  box(1.59,11.55,.035,0,-2.45,4.50,darker);
  // Broad aftercooler housing directly behind the cab, with tapered transitions.
  const cooler = (width, top) => hoodSection(width,3.22,top,.24);
  sectionHull([[.18,cooler(.96,4.48)],[.89,cooler(1.48,4.72)],
    [2.85,cooler(1.48,4.72)],[3.40,cooler(1.32,4.61)]],lightGreen);
  // GB&W 315's cab has an arched roof with the shoulders blending into the side sheets.
  function cabProfile(width, crown) {
    const shoulder = 3.92;
    const arch = Array.from({ length: 33 }, (_, i) => {
      const angle = i * Math.PI / 32;
      return [width * Math.cos(angle), shoulder + (crown - shoulder) * Math.sin(angle)];
    });
    return [[-width,1.54],[width,1.54],...arch];
  }
  sectionHull([[3.40,cabProfile(1.44,4.72)],[3.43,cabProfile(1.494,4.774)],
    [3.48,cabProfile(1.524,4.80)],[5.67,cabProfile(1.524,4.80)],
    [5.72,cabProfile(1.509,4.787)],[5.76,cabProfile(1.48,4.756)],
    [5.78,cabProfile(1.44,4.72)]],green);
  const shortHood = (width, top) => hoodSection(width,1.54,top,.16);
  sectionHull([[5.78,shortHood(.97,3.54)],[8.14,shortHood(.97,3.54)],
    [8.49,shortHood(.85,3.44)]],green);
  artwork(1.70,1.88,0,8.496,2.49,front,(ctx,w,h)=>stripes(ctx,w,h,green,white,-w*.76));
  for(const side of [-1,1]){
    artwork(1.50,.84,side*1.529,4.69,3.52,sideRotation(side),(ctx,w,h)=>{
      ctx.fillStyle=silver;ctx.beginPath();ctx.roundRect(1,1,w-2,h-2,38);ctx.fill();
      ctx.fillStyle=rubber;ctx.beginPath();ctx.roundRect(11,11,w-22,h-22,31);ctx.fill();
      ctx.fillStyle=glass;ctx.beginPath();ctx.roundRect(18,18,w-36,h-36,25);ctx.fill();
      ctx.fillStyle=rubber;ctx.fillRect(w*.49,16,12,h-32);
    });
    artwork(1.05,.68,side*1.529,4.68,2.69,sideRotation(side),(ctx,w,h)=>{
      ctx.fillStyle=green;ctx.fillRect(0,0,w,h);
      ctx.fillStyle=white;ctx.textAlign='center';ctx.font='bold 142px sans-serif';
      ctx.fillText('MHWA',w/2,h*.45);ctx.fillText('2455',w/2,h*.91);
    });
    box(.028,11.62,.09,side*.983,-2.48,2.43,white);
    box(.029,2.75,.09,side*.972,7.11,2.43,white);
    box(.030,2.37,.09,side*1.524,4.58,2.43,white);
    box(.039,1.65,.61,side*1.481,1.87,3.84,darker);
    for(let louver=0;louver<13;louver++){
      box(.044,1.61,.026,side*1.505,1.87,3.56+louver*.043,lightGreen);
    }
    box(.029,3.55,.65,side*.979,-6.32,3.92,black);
    for(let louver=0;louver<15;louver++){
      box(.035,3.50,.024,side*1.001,-6.32,3.62+louver*.041,darker);
    }
    for (const y of [-7.47,-6.32,-5.17]) box(.046,.038,.63,side*1.007,y,3.92,silver);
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
    for(const truck of [-5.65,5.65]){
      // Hi-Ad side frames have a deep central bolster and raised journal ends.
      box(.26,3.77,.20,side*1.01,truck,1.04,iron);
      box(.29,1.24,.37,side*1.05,truck,.73,iron);
      for(const direction of [-1,1]){
        const axle=truck+direction*1.4224;
        rod([side*.68,axle,.62],[side*.80,axle,.62],.508,black);
        rod([side*.80,axle,.62],[side*.84,axle,.62],.43,iron);
        rod([side*.99,axle,.62],[side*1.13,axle,.62],.185,iron);
        rod([side*1.13,axle,.62],[side*1.16,axle,.62],.119,'#6b6c68');
        box(.27,.48,.23,side*1.01,axle,.85,iron);
        rod([side*1.08,axle,.67],[side*1.08,truck+direction*.58,.89],.074,iron);
        for(let coil=0;coil<5;coil++){
          const z=.76+coil*.038;
          rod([side*1.13,truck+direction*.47,z],[side*1.13,truck+direction*.47,z+.026],.091,'#45484a');
        }
        rod([side*1.08,axle+direction*.19,.60],[side*1.10,axle+direction*.33,.91],.034,rust);
      }
    }
    artwork(.72,.49,side*.66,5.801,3.62,front,(ctx,w,h)=>{
      ctx.fillStyle=silver;ctx.beginPath();ctx.roundRect(1,1,w-2,h-2,60);ctx.fill();
      ctx.fillStyle=rubber;ctx.beginPath();ctx.roundRect(19,19,w-38,h-38,48);ctx.fill();
      ctx.fillStyle=glass;ctx.beginPath();ctx.roundRect(28,28,w-56,h-56,40);ctx.fill();
    });
    artwork(.83,.28,side*.68,5.82,3.98,front,(ctx,w,h)=>{
      ctx.fillStyle=rubber;ctx.beginPath();ctx.roundRect(1,1,w-2,h-2,36);ctx.fill();
      ctx.fillStyle=black;ctx.beginPath();ctx.roundRect(10,10,w-20,h-20,29);ctx.fill();
      ctx.fillStyle=white;ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold 139px sans-serif';ctx.fillText('2455',w/2,h/2);
    });
    for(const x of [.42,.66,.9]) rod([side*x,5.80,4.24],[side*x,5.85,4.24],.074,silver);
    rod([side*1.02,9.18,1.25],[side*1.02,9.25,1.25],.135,white);
    rod([side*.47,8.98,1.01],[side*.65,9.20,.68],.036,rubber);
    rod([side*.65,9.20,.68],[side*.77,9.31,.74],.036,rubber);
    rod([side*.28,5.86,3.38],[side*.78,5.89,3.67],.013,silver);
    rod([side*1.26,-8.91,1.49],[side*1.26,-8.91,2.47],.037,yellow);
    rod([side*1.26,-8.91,2.47],[side*.47,-8.91,2.47],.036,yellow);
    for (const z of [.51,.76,1.01]) box(.43,.35,.062,side*1.27,-8.90,z,iron);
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
  box(.65,.45,.12,0,-1.22,4.58,iron);
  box(.43,.27,.08,0,-1.22,4.66,black);
  for(const y of [-7.33,-6.13]){
    rod([0,y,4.50],[0,y,4.57],.53,black);
    for(let slat=-7;slat<=7;slat++) {
      const offset=slat*.066;
      box(2*Math.sqrt(.51**2-offset**2),.021,.018,0,y+offset,4.58,silver);
    }
  }
  rod([0,4.23,4.81],[0,4.68,4.81],.04,iron,.12);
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

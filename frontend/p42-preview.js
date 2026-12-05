import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js';

const layerId = 'amtrak-p42-test';
export const consistScale = 1.25;
const coachCount = 5;
const coachLength = 25.6;
const coachSpacing = 26.2;
const firstCoach = -23.75;
export const consistCenterOffset = (firstCoach - (coachCount - 1) * coachSpacing - coachLength / 2 + 10.68) / 2 * consistScale;
export const consistMinZoom = 16.5;

export function consistViewCenter(train) {
  const point = window.maplibregl.MercatorCoordinate.fromLngLat(train.position);
  const offset = consistCenterOffset * point.meterInMercatorCoordinateUnits();
  const heading = THREE.MathUtils.degToRad(train.bearing);
  return new window.maplibregl.MercatorCoordinate(
    point.x + Math.sin(heading) * offset,
    point.y - Math.cos(heading) * offset,
    point.z,
  ).toLngLat();
}

function model() {
  // Local metres: +Y points toward the nose, +Z is up.
  const train = new THREE.Group();
  let vehicle = train;
  const materials = {};
  const paint = (color, metalness = .15) => {
    const key = color + ':' + metalness;
    return materials[key] ??= new THREE.MeshStandardMaterial({ color, metalness, roughness: .54, side: THREE.DoubleSide });
  };
  const silver = 0xc4cdd5, blue = 0x07518d, dark = 0x252d36, red = 0xe2373c;
  function mesh(geometry, color, x = 0, y = 0, z = 0) {
    const part = new THREE.Mesh(geometry, paint(color));
    part.position.set(x, y, z);
    vehicle.add(part);
    return part;
  }
  const box = (w, l, h, x, y, z, color) => mesh(new THREE.BoxGeometry(w, l, h), color, x, y, z);
  function skin(points, color) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    return mesh(geometry, color);
  }
  const sections = [
    { y: -10.35, width: 1.43, roof: 4.27, stripe: 4.07 },
    { y: -9.75, width: 1.53, roof: 4.42, stripe: 3.91 },
    { y: -7.1, width: 1.53, roof: 4.42, stripe: 3.98 },
    { y: -4.5, width: 1.53, roof: 4.42, stripe: 4.17 },
    { y: 3.7, width: 1.53, roof: 4.42, stripe: 4.14 },
    { y: 6.65, width: 1.53, roof: 4.42, stripe: 3.22 },
    { y: 8.55, width: 1.49, roof: 4.20, stripe: 2.58 },
    { y: 10.18, width: 1.18, roof: 3.05, stripe: 2.48 },
    { y: 10.68, width: .92, roof: 2.45, stripe: 2.27 },
  ];
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    for (const side of [-1, 1]) {
      const x = p => side * p.width;
      skin([[x(a), a.y, 1.16], [x(b), b.y, 1.16], [x(b), b.y, b.stripe], [x(a), a.y, a.stripe]], silver);
      skin([[x(a), a.y, a.stripe], [x(b), b.y, b.stripe], [x(b), b.y, b.roof - .18], [x(a), a.y, a.roof - .18]], blue);
      skin([[x(a), a.y, 1.28], [x(b), b.y, 1.28], [x(b), b.y, 1.38], [x(a), a.y, 1.38]].map(([x,y,z]) => [x + side * .006,y,z]), red);
      skin([[x(a), a.y, a.roof - .18], [x(b), b.y, b.roof - .18], [side * (b.width - .23), b.y, b.roof], [side * (a.width - .23), a.y, a.roof]], blue);
    }
    skin([[-a.width + .23, a.y, a.roof], [-b.width + .23, b.y, b.roof], [b.width - .23, b.y, b.roof], [a.width - .23, a.y, a.roof]], blue);
  }
  box(1.84, .08, 1.30, 0, 10.67, 1.80, silver);
  box(2.80, .12, 2.65, 0, -10.31, 2.59, silver);
  box(2.66, 20.1, .43, 0, 0, 1, dark);
  box(2.14, 5.2, .56, 0, -.9, .66, dark);
  box(2.38, .22, .63, 0, 10.46, .72, dark);
  box(.32, .55, .23, 0, 10.90, .76, 0x775747);
  for (const side of [-1, 1]) {
    const face = (x1, x2, y1, y2, z1, z2, color) =>
      skin([[side*x1,y1,z1],[side*x2,y1,z1],[side*x2*.83,y2,z2],[side*x1,y2,z2]], color);
    face(.09, 1.15, 8.65, 9.58, 4.16, 3.50, dark);
    face(.15, 1.06, 8.76, 9.50, 4.09, 3.55, 0x48677b);
    box(.04, .86, .46, side*1.505, 7.22, 3.43, 0x263e50);
    box(.045, .66, .32, side*1.552, 5.73, 3.47, 0x354b58);
    box(.065, .04, .37, side*1.58, 5.43, 2.45, silver);
    box(.02, 3.9, .46, side*1.54, -6.65, 3.62, dark);
    for (let slat = 0; slat < 15; slat++) {
      box(.026, .045, .4, side*1.555, -8.45 + slat * .25, 3.62, 0x61717a);
    }
    for (const y of [-6.20, 6.1]) {
      box(.26, 2.9, .55, side*1.05, y, .77, dark);
      for (const axle of [y - .94, y + .94]) {
        const wheel = mesh(new THREE.CylinderGeometry(.47, .47, .24, 16), dark, side*.87, axle, .47);
        wheel.rotation.z = Math.PI / 2;
        const hub = mesh(new THREE.CylinderGeometry(.23, .23, .12, 12), 0x737f87, side*1.04, axle, .47);
        hub.rotation.z = Math.PI / 2;
      }
    }
    for (const [x,y,z,r] of [[.25,10.74,2.26,.12],[.78,10.75,1.68,.10]]) {
      const lamp = mesh(new THREE.CylinderGeometry(r, r, .06, 16), 0xfff6d9, side*x, y, z);
      lamp.rotation.x = Math.PI/2;
    }
  }
  for (const y of [-6.4, -4.8]) {
    box(1.6, .72, .15, 0, y, 4.44, dark);
    const fan = mesh(new THREE.CylinderGeometry(.31, .31, .05, 20), 0x687782, 0, y, 4.54);
    fan.rotation.x = Math.PI/2;
  }
  box(.48, .67, .22, 0, 2.3, 4.47, dark);

  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 112;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#153d64';
  ctx.font = 'italic bold 70px sans-serif';
  ctx.fillText('AMTRAK', 25, 56);
  for (let stripe = 0; stripe < 3; stripe++) {
    const x = 73 + stripe * 34;
    ctx.beginPath();
    ctx.moveTo(x, 90 + stripe * 6);
    ctx.quadraticCurveTo(x + 95, 62, 302, 61);
    ctx.quadraticCurveTo(x + 95, 76, x + 22, 102 + stripe * 3);
    ctx.fill();
  }
  const logo = new THREE.CanvasTexture(canvas);
  logo.colorSpace = THREE.SRGBColorSpace;
  const logoMaterial = new THREE.MeshBasicMaterial({ map: logo, transparent: true, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(3.8, .83), logoMaterial);
    badge.position.set(side * 1.548, -.4, 2.05);
    badge.rotation.set(Math.PI / 2, 0, side * Math.PI / 2, 'ZYX');
    train.add(badge);
  }

  const coach = new THREE.Group();
  vehicle = coach;
  box(3.10, coachLength, 2.48, 0, 0, 2.43, silver);
  box(2.68, 24.96, .20, 0, 0, 3.88, silver);
  for (const side of [-1, 1]) {
    skin([[side*1.55,-12.8,3.67],[side*1.55,12.8,3.67],[side*1.34,12.48,3.98],[side*1.34,-12.48,3.98]], silver);
  }
  box(2.81, 25.1, .35, 0, 0, 1.03, dark);
  box(1.82, 3.85, .43, 0, -1.2, .78, dark);
  for (const end of [-1, 1]) {
    box(1.08, .24, 1.98, 0, end * 12.83, 2.36, dark);
    box(.55, .09, .73, 0, end * 12.96, 2.76, 0x223c46);
    box(.26, .38, .19, 0, end * 13.02, .89, dark);
    box(2.18, 2.8, .45, 0, end * 8.6, .70, dark);
    for (const axle of [end * 8.6 - .9, end * 8.6 + .9]) {
      const wheels = mesh(new THREE.CylinderGeometry(.43, .43, 1.89, 16), dark, 0, axle, .43);
      wheels.rotation.z = Math.PI / 2;
    }
  }
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = 1024; sideCanvas.height = 128;
  const sidePaint = sideCanvas.getContext('2d');
  const steel = sidePaint.createLinearGradient(0, 0, 0, 128);
  steel.addColorStop(0, '#aebdc8');
  steel.addColorStop(.22, '#eef4f8');
  steel.addColorStop(1, '#9faeb9');
  sidePaint.fillStyle = steel;
  sidePaint.fillRect(0, 0, 1024, 128);
  for (let y = 8; y < 126; y += 5) {
    sidePaint.fillStyle = '#71859364';
    sidePaint.fillRect(0, y, 1024, 1);
  }
  sidePaint.fillStyle = '#173b59';
  sidePaint.fillRect(34, 37, 956, 33);
  sidePaint.fillStyle = '#ad343e';
  sidePaint.fillRect(34, 35, 956, 2);
  sidePaint.fillRect(0, 118, 1024, 2);
  for (let i = 0; i < 10; i++) {
    const x = 116 + i * 74 + (i >= 5 ? 14 : 0);
    sidePaint.fillStyle = '#0e1d25';
    sidePaint.fillRect(x, 40, 63, 24);
    sidePaint.fillStyle = '#517183';
    sidePaint.fillRect(x + 3, 42, 57, 18);
    sidePaint.fillStyle = '#a6c6cc';
    sidePaint.fillRect(x + 4, 43, 55, 3);
    sidePaint.fillStyle = '#15242d';
    sidePaint.fillRect(x + 31, 41, 2, 22);
  }
  for (const x of [14, 978]) {
    sidePaint.strokeStyle = '#657482';
    sidePaint.strokeRect(x, 12, 31, 102);
    sidePaint.fillStyle = '#304e5d';
    sidePaint.fillRect(x + 6, 37, 19, 25);
  }
  sidePaint.fillStyle = '#f3f7f9';
  sidePaint.font = 'italic bold 14px sans-serif';
  sidePaint.fillText('AMTRAK', 873, 59);
  const coachTexture = new THREE.CanvasTexture(sideCanvas);
  coachTexture.colorSpace = THREE.SRGBColorSpace;
  coachTexture.anisotropy = 4;
  const coachMaterial = new THREE.MeshStandardMaterial({ map: coachTexture, roughness: .48, metalness: .12, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(coachLength, 2.48), coachMaterial);
    panel.position.set(side * 1.557, 0, 2.43);
    panel.rotation.set(Math.PI / 2, 0, side * Math.PI / 2, 'ZYX');
    coach.add(panel);
  }
  for (let i = 0; i < coachCount; i++) {
    const car = coach.clone();
    car.position.y = firstCoach - i * coachSpacing;
    train.add(car);
  }
  return train;
}

export function createP42Layer(initialTrain) {
  return createLocomotiveLayer({ id: layerId, initialTrain, buildModel: model, minZoom: consistMinZoom, modelScale: consistScale });
}

export function createLocomotiveLayer({ id, initialTrain, buildModel, minZoom, modelScale = 1, shouldRender = () => true }) {
  let train = initialTrain, scene, camera, renderer, locomotive, map;
  const transform = new THREE.Matrix4(), rotation = new THREE.Matrix4();
  const translation = new THREE.Vector3(), scale = new THREE.Vector3();
  return {
    id, type: 'custom', renderingMode: '3d',
    update(nextTrain) {
      train = nextTrain;
      map?.triggerRepaint();
    },
    onAdd(nextMap, gl) {
      map = nextMap;
      camera = new THREE.Camera();
      scene = new THREE.Scene();
      locomotive = buildModel();
      scene.add(locomotive, new THREE.HemisphereLight(0xf2f8ff, 0x8d98a7, 1.8));
      const sun = new THREE.DirectionalLight(0xffffff, 2.7);
      sun.position.set(25, 18, 40);
      scene.add(sun);
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl });
      renderer.autoClear = false;
    },
    render(gl, args) {
      if (map.getZoom() < minZoom || !shouldRender(map)) return;
      const point = window.maplibregl.MercatorCoordinate.fromLngLat(train.position);
      const units = point.meterInMercatorCoordinateUnits() * modelScale;
      camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix);
      transform.makeTranslation(translation.set(point.x, point.y, point.z));
      transform.scale(scale.set(units, -units, units));
      transform.multiply(rotation.makeRotationZ(-THREE.MathUtils.degToRad(train.bearing)));
      camera.projectionMatrix.multiply(transform);
      renderer.resetState();
      renderer.render(scene, camera);
    },
    onRemove() {
      const geometry = new Set(), materials = new Set();
      locomotive.traverse(part => {
        if (part.isMesh) {
          geometry.add(part.geometry);
          materials.add(part.material);
        }
      });
      geometry.forEach(item => item.dispose());
      materials.forEach(item => { item.map?.dispose(); item.dispose(); });
      renderer.dispose();
    },
  };
}

import * as THREE from 'three';

// V9.2 石阶小路：从圣诞树脚延伸到木屋门廊。
// 关键点是“嵌进雪里”，不是“摆在雪上”：每块石板的顶面只比地形高 4–6 cm，
// 底部埋进高度场，边缘再用一圈压扁的雪团把石板和雪面接起来。
// 因此从低角度、侧角度都不会看到悬浮的石头或硬边贴片。

const PATH_POINTS = [
  [-2.35, -3.15],
  [-3.3, -4.5],
  [-4.6, -5.9],
  [-6.1, -7.4],
  [-7.6, -9.4],
  [-9.1, -11.4],
  [-10.4, -13.2],
  [-11.25, -14.55],
  [-11.6, -15.35],
];

function makeStoneTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8c8880';
  ctx.fillRect(0, 0, size, size);
  let seed = 7717;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 2600; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.4 + rand() * 1.8;
    const light = rand();
    ctx.fillStyle = light > 0.5
      ? `rgba(255,255,255,${0.03 + rand() * 0.09})`
      : `rgba(24,24,22,${0.03 + rand() * 0.1})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 几道细裂纹，让近景石板不是一块纯色塑料。
  for (let i = 0; i < 14; i += 1) {
    let x = rand() * size;
    let y = rand() * size;
    ctx.strokeStyle = `rgba(28,27,25,${0.12 + rand() * 0.16})`;
    ctx.lineWidth = 0.6 + rand();
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 4; s += 1) {
      x += (rand() - 0.5) * 18;
      y += (rand() - 0.5) * 18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1.4, 1.4);
  texture.anisotropy = 4;
  return texture;
}

function makeStoneGeometry() {
  const geometry = new THREE.CylinderGeometry(1, 1.04, 1, 7, 1, false);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-5) continue;
    const angle = Math.atan2(z, x);
    // 每块共用同一个几何，但顶点本身有轻微不圆，避免七边形过于工整。
    const wobble = 1
      + Math.sin(angle * 3 + 0.8) * 0.055
      + Math.sin(angle * 5 - 1.7) * 0.035
      + (y > 0 ? Math.sin(x * 6.2 + z * 4.1) * 0.03 : 0);
    position.setX(i, x * wobble);
    position.setZ(i, z * wobble);
    if (y > 0) position.setY(i, y + Math.sin(angle * 4 + 0.4) * 0.04);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function createStonePath({ sampleHeight, mobile = false } = {}) {
  const group = new THREE.Group();
  group.name = 'v92-stone-path';

  const curvePoints = PATH_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(curvePoints, false, 'catmullrom', 0.35);
  const length = curve.getLength();

  const slabCount = mobile ? 21 : 28;
  const stoneGeometry = makeStoneGeometry();
  const stoneTexture = makeStoneTexture();
  const stoneMaterial = new THREE.MeshStandardMaterial({
    color: '#cfcbc3',
    map: stoneTexture,
    bumpMap: stoneTexture,
    bumpScale: 0.014,
    roughness: 0.93,
    metalness: 0.02,
    envMapIntensity: 0.14,
  });
  const slabs = new THREE.InstancedMesh(stoneGeometry, stoneMaterial, slabCount);
  slabs.name = 'v92-path-slabs';
  slabs.receiveShadow = true;

  // 雪沿：每块石板周围 2 团雪，压扁、半埋，负责把石板边缘“化”进雪面。
  const snowGeometry = new THREE.SphereGeometry(1, 7, 5);
  const snowMaterial = new THREE.MeshStandardMaterial({
    color: '#d5e2de',
    roughness: 0.92,
    metalness: 0,
    envMapIntensity: 0.18,
  });
  const snowCount = slabCount * 2;
  const snowMesh = new THREE.InstancedMesh(snowGeometry, snowMaterial, snowCount);
  snowMesh.name = 'v92-path-snow-edges';
  snowMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let snowIndex = 0;
  const steps = 1 / Math.max(1, slabCount - 1);
  const stepHeight = mobile ? 0.045 : 0.04;

  for (let i = 0; i < slabCount; i += 1) {
    const u = THREE.MathUtils.clamp(i * steps + 0.015, 0, 0.995);
    const point = curve.getPoint(u);
    const tangent = curve.getTangent(u).setY(0).normalize();
    const angle = Math.atan2(tangent.x, tangent.z);

    // 末端两块略微抬高，与门廊台阶形成很轻的“石阶”节奏。
    const rise = i >= slabCount - 3 ? (i - (slabCount - 4)) * stepHeight : 0;

    const width = (mobile ? 0.43 : 0.46) * (0.9 + ((i * 37) % 11) / 55);
    const depth = width * (0.8 + ((i * 17) % 7) / 30);
    const thickness = 0.1;

    dummy.position.set(
      point.x + (i % 2 ? 0.03 : -0.026),
      sampleHeight(point.x, point.z) - 0.012 + rise,
      point.z + (i % 3 ? 0.014 : -0.022),
    );
    dummy.rotation.set(
      Math.sin(i * 1.7) * 0.012,
      angle + ((i * 23) % 9 - 4) * 0.04,
      ((i * 13) % 7 - 3) * 0.009,
    );
    dummy.scale.set(width, thickness, depth);
    dummy.updateMatrix();
    slabs.setMatrixAt(i, dummy.matrix);

    color.setHSL(0.085 + ((i * 31) % 13) / 1500, 0.012, 0.43 + ((i * 19) % 9) / 240);
    slabs.setColorAt(i, color);

    // 雪沿：只在左右两侧各压一团很扁的雪，把石板边缘埋进雪里。
    // V9.3 把 0.44 的亮白边降到 0.30：原来每块石头都像描了一圈白边，
    // 现在雪只是从边缘漫上来，局部盖住，不再形成连续的白色塑料轮廓。
    const side = new THREE.Vector3(-tangent.z, 0, tangent.x);
    for (let k = 0; k < 2; k += 1) {
      const lateral = k === 0 ? -1 : 1;
      const sx = point.x + side.x * lateral * width * 0.68 + tangent.x * 0.02;
      const sz = point.z + side.z * lateral * width * 0.68 + tangent.z * 0.02;
      const size = width * 0.30;
      dummy.position.set(sx, sampleHeight(sx, sz) + 0.002 + rise * 0.5, sz);
      dummy.rotation.set(0, angle + k * 0.9, 0);
      dummy.scale.set(size, 0.012, size * 0.86);
      dummy.updateMatrix();
      snowMesh.setMatrixAt(snowIndex, dummy.matrix);
      snowIndex += 1;
    }
  }
  slabs.instanceMatrix.needsUpdate = true;
  if (slabs.instanceColor) slabs.instanceColor.needsUpdate = true;
  snowMesh.instanceMatrix.needsUpdate = true;
  group.add(slabs, snowMesh);

  // 路径两侧很轻的压雪线：一条贴合地形的暗色窄带，暗示这里被反复走过。
  // 它不是白色平面，只做 0.006 的下压和极低透明度，不会形成亮片。
  const worn = [];
  const wornUvs = [];
  const wornIndices = [];
  const segments = mobile ? 34 : 56;
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const p = curve.getPoint(u);
    const t = curve.getTangent(u).setY(0).normalize();
    const side = new THREE.Vector3(-t.z, 0, t.x);
    for (const s of [-1, 1]) {
      const x = p.x + side.x * 0.62 * s;
      const z = p.z + side.z * 0.62 * s;
      worn.push(x, sampleHeight(x, z) + 0.006, z);
      wornUvs.push(s < 0 ? 0 : 1, u * 6);
    }
    if (i < segments) {
      const a = i * 2;
      wornIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const wornGeometry = new THREE.BufferGeometry();
  wornGeometry.setAttribute('position', new THREE.Float32BufferAttribute(worn, 3));
  wornGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(wornUvs, 2));
  wornGeometry.setIndex(wornIndices);
  wornGeometry.computeVertexNormals();
  const wornMaterial = new THREE.MeshStandardMaterial({
    color: '#aebbbb',
    transparent: true,
    opacity: 0.1,
    roughness: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const wornMesh = new THREE.Mesh(wornGeometry, wornMaterial);
  wornMesh.name = 'v92-path-worn-snow';
  wornMesh.renderOrder = 1;
  group.add(wornMesh);

  return {
    group,
    curve,
    length,
    dispose() {
      stoneGeometry.dispose();
      stoneTexture.dispose();
      stoneMaterial.dispose();
      snowGeometry.dispose();
      snowMaterial.dispose();
      wornGeometry.dispose();
      wornMaterial.dispose();
    },
  };
}

import * as THREE from 'three';

/**
 * A tiny hand-built environment for reflections. Shipping a studio HDR would
 * add megabytes and licensing noise; three emissive panels give glass and gold
 * the highlights they need.
 */
export function createEnvironment(renderer) {
  const scene = new THREE.Scene();
  const geometries = [];
  const materials = [];

  const sphereGeometry = new THREE.SphereGeometry(18, 32, 16);
  const sphereMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#0a2028'),
    side: THREE.BackSide,
  });
  geometries.push(sphereGeometry);
  materials.push(sphereMaterial);
  scene.add(new THREE.Mesh(sphereGeometry, sphereMaterial));

  const panelGeometry = new THREE.PlaneGeometry(8, 4);
  geometries.push(panelGeometry);

  const panels = [
    { color: '#ffcf9a', position: [-6, 7, -4], scale: 1.4 },
    { color: '#8fd9cf', position: [8, 3, 2], scale: 1.0 },
    { color: '#fff2da', position: [0, 2, 10], scale: 1.2 },
    { color: '#7a4b2a', position: [0, -2, -8], scale: 1.6 },
  ];

  for (const panel of panels) {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(panel.color),
      side: THREE.DoubleSide,
    });
    materials.push(material);
    const mesh = new THREE.Mesh(panelGeometry, material);
    mesh.position.set(...panel.position);
    mesh.lookAt(0, 2, 0);
    mesh.scale.setScalar(panel.scale);
    scene.add(mesh);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const target = pmrem.fromScene(scene, 0.04);
  const texture = target.texture;

  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  pmrem.dispose();

  return {
    texture,
    dispose() {
      texture.dispose();
    },
  };
}

/**
 * 软件渲染器（SwiftShader / llvmpipe）下 PMREM 会把首屏拖慢十几秒。
 * 这里用 6 张 64px 的 Canvas 立方图做一个轻量环境：没有预滤波，
 * 但足以让金属与玻璃保留方向性高光，而不是黑成一片。
 */
export function createFallbackEnvironment() {
  const size = 64;
  const faces = [];
  for (let face = 0; face < 6; face += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, size);
    sky.addColorStop(0, '#0a2028');
    sky.addColorStop(0.55, '#17302f');
    sky.addColorStop(1, '#2a2018');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, size, size);
    const warm = ctx.createRadialGradient(size * 0.62, size * 0.45, 2, size * 0.62, size * 0.45, size * 0.42);
    warm.addColorStop(0, 'rgba(255, 214, 166, 0.95)');
    warm.addColorStop(0.45, 'rgba(255, 178, 108, 0.38)');
    warm.addColorStop(1, 'rgba(255, 150, 80, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, size, size);
    const cool = ctx.createRadialGradient(size * 0.18, size * 0.72, 1, size * 0.18, size * 0.72, size * 0.38);
    cool.addColorStop(0, 'rgba(150, 226, 210, 0.55)');
    cool.addColorStop(1, 'rgba(120, 200, 190, 0)');
    ctx.fillStyle = cool;
    ctx.fillRect(0, 0, size, size);
    faces.push(canvas);
  }
  const texture = new THREE.CubeTexture(faces);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return {
    texture,
    dispose() {
      texture.dispose();
    },
  };
}

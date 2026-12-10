import * as THREE from 'three';
import { config } from '../config.js';
import { makeGlowTexture, makeShadowTexture } from '../utils/textures.js';
import { makeRandom } from '../utils/math.js';

/**
 * The tree alone read as a studio prop floating in a dark void. This layer gives
 * it a place: a snowbound clearing, a distant pine line, one warm cabin, a
 * lantern, gifts, and small fairy lights. Everything is deliberately low-detail
 * and desaturated so it stays scenery, not a second hero.
 */
export function createWinterScene() {
  const group = new THREE.Group();
  group.name = 'winter-scenery';
  const random = makeRandom(103);
  const glowTexture = makeGlowTexture(128);
  const shadowTexture = makeShadowTexture(256);

  const wood = new THREE.MeshStandardMaterial({
    color: '#3a2a20',
    roughness: 0.86,
    metalness: 0.04,
  });
  const woodDark = new THREE.MeshStandardMaterial({
    color: '#251a14',
    roughness: 0.92,
  });
  const snow = new THREE.MeshStandardMaterial({
    color: '#aebfc0',
    roughness: 0.94,
    metalness: 0.02,
    emissive: '#102428',
    emissiveIntensity: 0.24,
    flatShading: true,
  });
  const snowBright = new THREE.MeshStandardMaterial({
    color: '#c7d6d4',
    roughness: 0.9,
    emissive: '#1a3031',
    emissiveIntensity: 0.18,
    flatShading: true,
  });
  const warmGlass = new THREE.MeshBasicMaterial({ color: '#ffb568' });
  const wreathGreen = new THREE.MeshStandardMaterial({
    color: '#1d4d38',
    roughness: 0.85,
    emissive: '#0d2a1e',
    emissiveIntensity: 0.3,
  });

  const treeGeo = new THREE.ConeGeometry(1, 1, 7, 1, false);
  treeGeo.translate(0, 0.5, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.07, 0.11, 1, 5);
  trunkGeo.translate(0, 0.5, 0);

  // ---- distant pine line ------------------------------------------------
  // v29 read as three identical cones per tree, evenly spaced: a paper cutout
  // forest. V3 varies height, width, lean and spacing per layer and pushes two
  // depth bands into the fog, so the treeline is irregular instead of tiled.
  const forest = new THREE.InstancedMesh(
    treeGeo,
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      fog: true,
    }),
    38 * 4,
  );
  forest.name = 'distant-pines';
  forest.frustumCulled = false;
  const trunks = new THREE.InstancedMesh(trunkGeo, woodDark, 38);
  trunks.name = 'distant-pine-trunks';
  trunks.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const pineColors = ['#1c3c36', '#22453d', '#183a33', '#264940', '#163530'];
  let foliageIndex = 0;
  for (let i = 0; i < 38; i += 1) {
    // leave a small gap toward the camera so the clearing stays readable
    const angle = 0.6 + (i / 38) * Math.PI * 2 * 0.9 + random.range(-0.05, 0.05);
    const near = i % 4 === 0;
    const radius = near ? random.range(16.4, 20.5) : random.range(23, 38);
    const x = Math.sin(angle) * radius;
    const z = Math.cos(angle) * radius;
    const height = near ? random.range(3.0, 4.8) : random.range(4.4, 8.0);
    const width = near ? random.range(0.58, 0.94) : random.range(0.6, 1.24);
    const baseY = -0.14;
    const ringPhase = random.range(0, Math.PI * 2);

    for (let layer = 0; layer < 4; layer += 1) {
      const u = layer / 4;
      const layerRadius = width * (1 - u * 0.66) * random.range(0.82, 1.12);
      const layerHeight = height * (0.4 - u * 0.065) * random.range(0.9, 1.1);
      const offset = height * u * 0.24;
      dummy.position.set(
        x + Math.sin(ringPhase + layer) * 0.18,
        baseY + offset,
        z + Math.cos(ringPhase + layer) * 0.18,
      );
      dummy.scale.set(
        layerRadius * random.range(0.78, 1.16),
        layerHeight,
        layerRadius * random.range(0.78, 1.16),
      );
      dummy.rotation.set(
        random.range(-0.03, 0.03),
        random.range(0, Math.PI),
        random.range(-0.05, 0.05),
      );
      dummy.updateMatrix();
      forest.setMatrixAt(foliageIndex, dummy.matrix);
      const color = new THREE.Color(pineColors[i % pineColors.length]);
      color.offsetHSL(0, random.range(-0.02, 0.02), random.range(-0.045, 0.04));
      forest.setColorAt(foliageIndex, color);
      foliageIndex += 1;
    }

    dummy.position.set(x, baseY, z);
    dummy.scale.set(width, height * 0.34, width);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
  }
  forest.instanceMatrix.needsUpdate = true;
  forest.instanceColor.needsUpdate = true;
  trunks.instanceMatrix.needsUpdate = true;
  group.add(forest, trunks);

  // ---- far treeline: breaks the hard snow horizon into a soft dark band ---
  const farCount = 72;
  const farForest = new THREE.InstancedMesh(
    treeGeo,
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      fog: true,
    }),
    farCount,
  );
  farForest.name = 'far-treeline';
  farForest.frustumCulled = false;
  for (let i = 0; i < farCount; i += 1) {
    const angle = (i / farCount) * Math.PI * 2 + random.range(-0.03, 0.03);
    const radius = random.range(33, 57);
    const x = Math.sin(angle) * radius;
    const z = Math.cos(angle) * radius;
    const height = random.range(4.2, 9.4);
    const width = random.range(0.85, 2.2);
    dummy.position.set(x, -0.4, z);
    dummy.scale.set(width, height, width);
    dummy.rotation.set(0, random.range(0, Math.PI), random.range(-0.02, 0.02));
    dummy.updateMatrix();
    farForest.setMatrixAt(i, dummy.matrix);
    const color = new THREE.Color('#2b4a46');
    color.offsetHSL(0, random.range(-0.03, 0.02), random.range(-0.025, 0.025));
    farForest.setColorAt(i, color);
  }
  farForest.instanceMatrix.needsUpdate = true;
  farForest.instanceColor.needsUpdate = true;
  group.add(farForest);

  // ---- contact shadow under the hero tree -------------------------------
  const heroShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 8.2),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  heroShadow.name = 'tree-contact-shadow';
  heroShadow.rotation.x = -Math.PI / 2;
  heroShadow.position.y = 0.008;
  group.add(heroShadow);

  // ---- a small cabin, windows lit ---------------------------------------
  const cabin = new THREE.Group();
  cabin.name = 'cabin';
  cabin.position.set(-8.2, 0, -3.2);
  cabin.rotation.y = 0.22;

  const cabinShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.3, 3.6),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  cabinShadow.rotation.x = -Math.PI / 2;
  cabinShadow.position.y = 0.012;
  cabin.add(cabinShadow);

  // warm window light spilling onto the snow in front of the cabin
  const cabinLightPool = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 2.8),
    new THREE.MeshBasicMaterial({
      map: glowTexture,
      color: '#ffb168',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  cabinLightPool.rotation.x = -Math.PI / 2;
  cabinLightPool.position.set(0, 0.018, 1.25);
  cabin.add(cabinLightPool);

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.85, 1.95), wood);
  body.position.y = 0.925;
  cabin.add(body);

  for (let i = 0; i < 4; i += 1) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.035, 1.98), woodDark);
    seam.position.y = 0.45 + i * 0.42;
    cabin.add(seam);
  }

  const roofLeft = new THREE.Group();
  roofLeft.position.set(-0.68, 1.92, 0);
  roofLeft.rotation.z = 0.52;
  const roofLeftMesh = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 2.25), woodDark);
  roofLeft.add(roofLeftMesh);
  const roofLeftSnow = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.08, 2.3), snowBright);
  roofLeftSnow.position.y = 0.09;
  roofLeft.add(roofLeftSnow);
  cabin.add(roofLeft);

  const roofRight = new THREE.Group();
  roofRight.position.set(0.68, 1.92, 0);
  roofRight.rotation.z = -0.52;
  const roofRightMesh = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 2.25), woodDark);
  roofRight.add(roofRightMesh);
  const roofRightSnow = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.08, 2.3), snowBright);
  roofRightSnow.position.y = 0.09;
  roofRight.add(roofRightSnow);
  cabin.add(roofRight);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.15, 0.38), woodDark);
  chimney.position.set(0.92, 2.3, 0.1);
  cabin.add(chimney);
  const chimneySnow = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.45), snowBright);
  chimneySnow.position.set(0.92, 2.9, 0.1);
  cabin.add(chimneySnow);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.2, 0.06), woodDark);
  door.position.set(-0.1, 0.62, 0.995);
  cabin.add(door);

  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.045, 5, 12), wreathGreen);
  wreath.position.set(-0.1, 1.12, 1.035);
  cabin.add(wreath);

  const bowMaterial = new THREE.MeshStandardMaterial({
    color: '#8c2430',
    roughness: 0.58,
    metalness: 0.05,
  });
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), bowMaterial);
    loop.scale.set(1.25, 0.62, 0.35);
    loop.position.set(-0.1 + side * 0.1, 1.29, 1.07);
    loop.rotation.z = side * 0.55;
    cabin.add(loop);
  }
  const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 7, 5), bowMaterial);
  bowKnot.position.set(-0.1, 1.28, 1.075);
  cabin.add(bowKnot);

  const eaveCount = 9;
  const eavePositions = new Float32Array(eaveCount * 3);
  for (let i = 0; i < eaveCount; i += 1) {
    const u = i / (eaveCount - 1);
    eavePositions[i * 3] = -1.2 + u * 2.38;
    eavePositions[i * 3 + 1] = 1.84 + Math.sin(u * Math.PI) * 0.06;
    eavePositions[i * 3 + 2] = 1.15;
  }
  const eaveGeometry = new THREE.BufferGeometry();
  eaveGeometry.setAttribute('position', new THREE.BufferAttribute(eavePositions, 3));
  const eaveMaterial = new THREE.PointsMaterial({
    color: '#ffc47e',
    map: glowTexture,
    size: 0.27,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const eaveLights = new THREE.Points(eaveGeometry, eaveMaterial);
  eaveLights.name = 'cabin-eave-lights';
  cabin.add(eaveLights);

  const windowPositions = [-0.76, 0.63];
  for (const x of windowPositions) {
    const windowFrame = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.06), woodDark);
    windowFrame.position.set(x, 1.25, 0.99);
    cabin.add(windowFrame);
    const windowGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.43), warmGlass);
    windowGlass.position.set(x, 1.25, 1.028);
    cabin.add(windowGlass);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: '#ffb36b',
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.scale.set(1.35, 1.35, 1);
    glow.position.set(x, 1.25, 1.15);
    cabin.add(glow);
  }

  const cabinGlow = new THREE.PointLight('#ffac68', 1.1, 7, 2);
  cabinGlow.position.set(0, 1.3, 0.8);
  cabin.add(cabinGlow);
  group.add(cabin);

  // ---- an old park lantern ----------------------------------------------
  const lamp = new THREE.Group();
  lamp.name = 'lantern';
  lamp.position.set(7.4, 0, -1.8);
  const lampShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
  );
  lampShadow.rotation.x = -Math.PI / 2;
  lampShadow.position.y = 0.012;
  lamp.add(lampShadow);

  const lampLightPool = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 2.1),
    new THREE.MeshBasicMaterial({
      map: glowTexture,
      color: '#ffb168',
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  lampLightPool.rotation.x = -Math.PI / 2;
  lampLightPool.position.y = 0.02;
  lamp.add(lampLightPool);
  const poleMaterial = new THREE.MeshStandardMaterial({
    color: '#1b2320',
    roughness: 0.55,
    metalness: 0.55,
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 3.15, 6), poleMaterial);
  pole.position.y = 1.58;
  lamp.add(pole);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.2, 6), snowBright);
  foot.position.y = 0.08;
  lamp.add(foot);
  const lanternFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.42), woodDark);
  lanternFrame.position.y = 3.18;
  lamp.add(lanternFrame);
  const lanternGlass = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 0.32), warmGlass);
  lanternGlass.position.y = 3.18;
  lamp.add(lanternGlass);
  const lanternRoof = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.24, 4), woodDark);
  lanternRoof.position.y = 3.58;
  lanternRoof.rotation.y = Math.PI / 4;
  lamp.add(lanternRoof);
  const lanternSnow = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.11, 4), snowBright);
  lanternSnow.position.y = 3.67;
  lanternSnow.rotation.y = Math.PI / 4;
  lamp.add(lanternSnow);
  const lanternGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: '#ffb56e',
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  lanternGlow.scale.set(1.7, 1.7, 1);
  lanternGlow.position.y = 3.18;
  lamp.add(lanternGlow);
  group.add(lamp);

  // ---- presents at the foot of the tree ---------------------------------
  const gifts = new THREE.Group();
  gifts.name = 'presents';
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const ribbonGeo = new THREE.BoxGeometry(1, 1, 1);
  const bowGeo = new THREE.TorusGeometry(0.13, 0.028, 6, 12);
  const giftMaterials = {
    cranberry: new THREE.MeshStandardMaterial({ color: '#742334', roughness: 0.52, metalness: 0.06 }),
    cream: new THREE.MeshStandardMaterial({ color: '#d7c7ab', roughness: 0.7, metalness: 0.03 }),
    pine: new THREE.MeshStandardMaterial({ color: '#24493a', roughness: 0.58, metalness: 0.04 }),
  };
  const ribbonMaterial = new THREE.MeshStandardMaterial({
    color: '#d3a85d',
    roughness: 0.32,
    metalness: 0.48,
    emissive: '#33210b',
    emissiveIntensity: 0.25,
  });

  const makeGift = (x, z, w, h, d, material, rotation = 0) => {
    const gift = new THREE.Group();
    gift.position.set(x, 0, z);
    gift.rotation.y = rotation;

    const body = new THREE.Mesh(boxGeo, material);
    body.scale.set(w, h, d);
    body.position.y = h / 2;
    gift.add(body);

    const bandA = new THREE.Mesh(ribbonGeo, ribbonMaterial);
    bandA.scale.set(w * 1.012, h * 0.13, d * 1.012);
    bandA.position.y = h / 2;
    gift.add(bandA);

    const bandB = new THREE.Mesh(ribbonGeo, ribbonMaterial);
    bandB.scale.set(w * 0.13, h * 1.012, d * 1.012);
    bandB.position.y = h / 2;
    gift.add(bandB);

    const bow = new THREE.Mesh(bowGeo, ribbonMaterial);
    bow.scale.setScalar(Math.min(w, d) * 0.9);
    bow.position.set(0, h + 0.02, 0);
    bow.rotation.x = Math.PI / 2;
    gift.add(bow);

    gifts.add(gift);
  };

  makeGift(-2.95, 2.55, 0.82, 0.66, 0.76, giftMaterials.cranberry, 0.18);
  makeGift(-2.1, 2.95, 0.58, 0.5, 0.6, giftMaterials.cream, -0.24);
  makeGift(2.0, 2.6, 0.9, 0.78, 0.84, giftMaterials.pine, -0.12);
  makeGift(2.95, 1.85, 0.58, 0.48, 0.62, giftMaterials.cranberry, 0.32);
  group.add(gifts);

  // ---- tiny warm lights in the clearing --------------------------------
  const fairyCount = 34;
  const fairyPositions = new Float32Array(fairyCount * 3);
  const fairyColors = new Float32Array(fairyCount * 3);
  for (let i = 0; i < fairyCount; i += 1) {
    const angle = 0.58 + (i / fairyCount) * Math.PI * 2 * 0.82;
    const radius = random.range(9.5, 18);
    fairyPositions[i * 3] = Math.sin(angle) * radius;
    fairyPositions[i * 3 + 1] = random.range(0.45, 2.8);
    fairyPositions[i * 3 + 2] = Math.cos(angle) * radius;
    const color = new THREE.Color(i % 5 === 0 ? '#ffcf8c' : config.theme.warm);
    fairyColors[i * 3] = color.r;
    fairyColors[i * 3 + 1] = color.g;
    fairyColors[i * 3 + 2] = color.b;
  }
  const fairyGeometry = new THREE.BufferGeometry();
  fairyGeometry.setAttribute('position', new THREE.BufferAttribute(fairyPositions, 3));
  fairyGeometry.setAttribute('color', new THREE.BufferAttribute(fairyColors, 3));
  const fairyMaterial = new THREE.PointsMaterial({
    color: '#ffffff',
    map: glowTexture,
    size: 0.24,
    vertexColors: true,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const fairy = new THREE.Points(fairyGeometry, fairyMaterial);
  fairy.name = 'far-fairy-lights';
  fairy.frustumCulled = false;
  group.add(fairy);

  const ownedGeometries = new Set();
  const ownedMaterials = new Set();
  const ownedTextures = new Set([glowTexture]);
  group.traverse((object) => {
    if (object.geometry) ownedGeometries.add(object.geometry);
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      ownedMaterials.add(material);
      if (material.map) ownedTextures.add(material.map);
    }
  });

  return {
    group,
    setViewport(width, height = 1) {
      const portrait = width < 780 && height > width * 1.2;
      cabin.position.set(portrait ? -5.2 : -8.2, 0, portrait ? -4.8 : -3.2);
      cabin.rotation.y = portrait ? 0.36 : 0.22;
      cabin.scale.setScalar(portrait ? 0.96 : 1);
      lamp.position.set(portrait ? 5.1 : 7.4, 0, portrait ? -3.7 : -1.8);
      lamp.scale.setScalar(portrait ? 0.95 : 1);
      gifts.scale.setScalar(portrait ? 0.88 : 1);
    },
    update(dt, time) {
      fairyMaterial.opacity = 0.54 + Math.sin(time * 0.65) * 0.09;
    },
    dispose() {
      for (const geometry of ownedGeometries) geometry.dispose();
      for (const material of ownedMaterials) material.dispose();
      for (const texture of ownedTextures) texture.dispose();
    },
  };
}

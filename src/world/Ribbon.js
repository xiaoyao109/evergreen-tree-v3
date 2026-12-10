import * as THREE from 'three';
import { config } from '../config.js';
import { makeGlowTexture, makePhotoBackTexture } from '../utils/textures.js';
import { damp, easeInOutCubic, clamp } from '../utils/math.js';
import { TREE, profileRadius, yAt } from './treeShape.js';

const PHOTO_W = 1.0;
const PHOTO_H = 1.25;
const FRAME_W = 1.1;
const FRAME_H = 1.36;
const BAND_PAD = 0.8;
const THREAD_PAD = 0.88;
const CARD_PAD = 0.92;
const START_T = 0.16;
const END_T = 0.84;
const TURNS = 1.38;
const START_ANGLE = 0.24;

function roundedRectShape(width, height, radius) {
  const w = width / 2;
  const h = height / 2;
  const r = Math.min(radius, w, h);
  const shape = new THREE.Shape();
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);
  return shape;
}

function helixPosition(t, angle, pad = CARD_PAD) {
  const radius = profileRadius(t) + pad;
  return new THREE.Vector3(Math.cos(angle) * radius, yAt(t) + 0.1, Math.sin(angle) * radius);
}

/**
 * A wide velvet strip riding the same helix as the photos. The thin wire alone
 * read as floating pendants; a continuous band gives the ribbon body and keeps
 * the cards visually attached to one gesture.
 */
function makeBand(samples, width, color) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < samples.length; i += 1) {
    const p = samples[i];
    const tangent = (i < samples.length - 1 ? samples[i + 1].clone().sub(p) : p.clone().sub(samples[i - 1])).normalize();
    const radial = new THREE.Vector3(p.x, 0, p.z).normalize();
    const normal = radial.clone().normalize();
    const side = new THREE.Vector3().crossVectors(radial, tangent).normalize();
    const hw = side.multiplyScalar(width * 0.5);

    positions.push(p.x - hw.x, p.y - hw.y, p.z - hw.z);
    positions.push(p.x + hw.x, p.y + hw.y, p.z + hw.z);
    normals.push(normal.x, normal.y, normal.z, normal.x, normal.y, normal.z);
    const u = i / (samples.length - 1);
    uvs.push(u, 0, u, 1);

    if (i < samples.length - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);

  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: 0.78,
    metalness: 0.06,
    emissive: new THREE.Color('#120508'),
    emissiveIntensity: 0.3,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.96,
    depthWrite: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, geometry, material };
}

function makeThread(points, radius, color, opacity, additive = false) {
  const path = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  const geometry = new THREE.TubeGeometry(path, 280, radius, 5, false);
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, geometry, material };
}

export function createRibbon(photos, options = {}) {
  const group = new THREE.Group();
  group.name = 'photo-ribbon';
  const count = photos.length;
  const glowTexture = makeGlowTexture(128);
  const compact = (options.compact ?? window.innerWidth < 780);
  const bandPad = compact ? 0.4 : BAND_PAD;
  const threadPad = compact ? 0.5 : THREAD_PAD;
  const cardPad = compact ? 0.55 : CARD_PAD;

  const frameShape = roundedRectShape(FRAME_W, FRAME_H, 0.07);
  const frameGeometry = new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.035,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    bevelSegments: 1,
    curveSegments: 4,
  });
  frameGeometry.translate(0, 0, -0.0175);

  const photoGeometry = new THREE.PlaneGeometry(PHOTO_W, PHOTO_H);
  const backGeometry = new THREE.PlaneGeometry(FRAME_W * 0.94, FRAME_H * 0.94);

  const pathPoints = [];
  const bandPoints = [];
  const basePositions = [];

  for (let i = 0; i <= 64; i += 1) {
    const u = i / 64;
    const t = START_T + (END_T - START_T) * u;
    const angle = START_ANGLE + TURNS * Math.PI * 2 * u;
    pathPoints.push(helixPosition(t, angle, threadPad));
    bandPoints.push(helixPosition(t, angle, bandPad));
  }

  for (let i = 0; i < count; i += 1) {
    const u = count === 1 ? 0.5 : i / (count - 1);
    const t = START_T + (END_T - START_T) * u;
    const angle = START_ANGLE + TURNS * Math.PI * 2 * u;
    basePositions.push(helixPosition(t, angle, cardPad));
  }

  const bandCurve = new THREE.CatmullRomCurve3(bandPoints, false, 'centripetal', 0.5);
  const bandSamples = bandCurve.getPoints(220);
  const band = makeBand(bandSamples, 0.23, '#3c1821');
  group.add(band.mesh);

  // hairline gold selvedge: keeps the band readable where foliage hides it
  const edgeA = [];
  const edgeB = [];
  for (let i = 0; i < bandSamples.length; i += 3) {
    const p = bandSamples[i];
    const tangent = (i < bandSamples.length - 3 ? bandSamples[i + 3].clone().sub(p) : p.clone().sub(bandSamples[i - 3])).normalize();
    const radial = new THREE.Vector3(p.x, 0, p.z).normalize();
    const side = new THREE.Vector3().crossVectors(radial, tangent).normalize().multiplyScalar(0.1);
    edgeA.push(p.clone().sub(side));
    edgeB.push(p.clone().add(side));
  }
  const edgeThreadA = makeThread(edgeA, 0.006, '#dcb472', 1);
  const edgeThreadB = makeThread(edgeB, 0.006, '#dcb472', 1);
  group.add(edgeThreadA.mesh, edgeThreadB.mesh);

  const thread = makeThread(pathPoints, 0.013, '#c9a45c', 0.95);
  group.add(thread.mesh);

  const glowThread = makeThread(pathPoints, 0.045, '#ffd9a0', 0.15, true);
  group.add(glowThread.mesh);

  const ringGeometry = new THREE.TorusGeometry(5.0, 0.012, 6, 160);
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffd08a'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  ring.rotation.x = Math.PI / 2 + 0.36;
  ring.position.y = 8.85;
  ring.visible = false;
  ring.frustumCulled = false;
  group.add(ring);

  const ringGlowGeometry = new THREE.TorusGeometry(5.0, 0.05, 6, 160);
  const ringGlowMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffbf78'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ringGlow = new THREE.Mesh(ringGlowGeometry, ringGlowMaterial);
  ringGlow.rotation.x = Math.PI / 2 + 0.36;
  ringGlow.position.y = 8.85;
  ringGlow.visible = false;
  ringGlow.frustumCulled = false;
  group.add(ringGlow);

  // small gold beads fill the gaps between photographs on the halo
  const beadCount = 72;
  const beadArray = new Float32Array(beadCount * 3);
  const layoutBeads = (radiusZ, centerY, tilt, radiusX = radiusZ) => {
    for (let i = 0; i < beadCount; i += 1) {
      const a = (i / beadCount) * Math.PI * 2 + 0.32;
      beadArray[i * 3] = Math.cos(a) * radiusX;
      beadArray[i * 3 + 1] = centerY - Math.sin(a) * radiusZ * Math.sin(tilt);
      beadArray[i * 3 + 2] = Math.sin(a) * radiusZ * Math.cos(tilt);
    }
    beadGeometry.attributes.position.needsUpdate = true;
  };
  const beadGeometry = new THREE.BufferGeometry();
  beadGeometry.setAttribute('position', new THREE.BufferAttribute(beadArray, 3));
  layoutBeads(5.0, 8.85, 0.36);
  const beadMaterial = new THREE.PointsMaterial({
    color: new THREE.Color('#ffd59a'),
    size: 0.028,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const ringBeads = new THREE.Points(beadGeometry, beadMaterial);
  ringBeads.frustumCulled = false;
  group.add(ringBeads);

  const items = [];

  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');

  for (let i = 0; i < count; i += 1) {
    const photo = photos[i];
    const base = basePositions[i];

    const itemGroup = new THREE.Group();
    itemGroup.name = `photo-${i}`;
    itemGroup.position.copy(base);

    const outward = new THREE.Vector3(base.x, 0, base.z).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(up, outward).normalize();
    const basis = new THREE.Matrix4().makeBasis(right, up, outward);
    const baseQuat = new THREE.Quaternion().setFromRotationMatrix(basis);

    // a little human irregularity, otherwise the ribbon reads as machined
    const roll = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad((i % 2 === 0 ? 1 : -1) * 1.6),
        THREE.MathUtils.degToRad((i % 3 === 0 ? -1 : 1) * 6),
        THREE.MathUtils.degToRad((i - count / 2) * 1.2),
      ),
    );
    baseQuat.multiply(roll);

    const frameMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d3a862'),
      roughness: 0.3,
      metalness: 0.52,
      emissive: new THREE.Color('#33200a'),
      emissiveIntensity: 0.28,
      envMapIntensity: 1.05,
    });
    const frame = new THREE.Mesh(frameGeometry, frameMaterial);
    frame.name = `frame-${i}`;
    frame.userData.index = i;
    itemGroup.add(frame);

    const backTexture = makePhotoBackTexture(i, count);
    const backMaterial = new THREE.MeshBasicMaterial({
      map: backTexture,
      color: new THREE.Color('#ffffff'),
      side: THREE.FrontSide,
    });
    const backPlate = new THREE.Mesh(backGeometry, backMaterial);
    backPlate.position.z = -0.026;
    backPlate.rotation.y = Math.PI;
    backPlate.name = `photo-back-${i}`;
    backPlate.userData.index = i;
    itemGroup.add(backPlate);

    const photoMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffffff'),
      map: null,
      side: THREE.FrontSide,
    });
    const photoMesh = new THREE.Mesh(photoGeometry, photoMaterial);
    photoMesh.position.z = 0.045;
    photoMesh.name = `photo-plane-${i}`;
    photoMesh.userData.index = i;
    itemGroup.add(photoMesh);

    const glowMaterial = new THREE.SpriteMaterial({
      map: glowTexture,
      color: new THREE.Color('#ffc48a'),
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glow = new THREE.Sprite(glowMaterial);
    glow.scale.set(2.1, 2.4, 1);
    glow.position.z = -0.03;
    itemGroup.add(glow);

    group.add(itemGroup);

    const item = {
      index: i,
      group: itemGroup,
      frame,
      frameMaterial,
      frameBaseColor: frameMaterial.color.clone(),
      photo: photoMesh,
      photoMaterial,
      backPlate,
      backMaterial,
      backTexture,
      backBaseColor: backMaterial.color.clone(),
      photoBaseColor: photoMaterial.color.clone(),
      glow,
      glowMaterial,
      basePosition: base.clone(),
      baseQuaternion: baseQuat.clone(),
      outward,
      data: photo,
      phase: i * 0.83 + 0.4,
      focusW: 0,
      focusTarget: 0,
      focusDelay: 0,
      eggW: 0,
      eggTarget: 0,
      eggDelay: 0,
      dimW: 1,
      dimTarget: 1,
      backW: 1,
      hover: 0,
      hoverTarget: 0,
      texture: null,
      ready: false,
    };

    items.push(item);

    loader.load(
      photo.src,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = options.anisotropy ?? 4;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = true;
        photoMaterial.map = texture;
        photoMaterial.needsUpdate = true;
        item.texture = texture;
        item.ready = true;
        if (options.onPhotoReady) options.onPhotoReady(i);
      },
      undefined,
      () => {
        item.ready = true;
        item.loadError = true;
        options.onPhotoError?.(i);
        if (options.onPhotoReady) options.onPhotoReady(i);
      },
    );
  }

  // Frame and photo planes are generous enough for picking; an extra invisible
  // plate per card only added draw calls and sorting artifacts.
  const hits = items.flatMap((item) => [item.frame, item.photo, item.backPlate]);

  const tmpQuat = new THREE.Quaternion();
  const tmpQuatDelta = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpPos = new THREE.Vector3();
  const tmpRing = new THREE.Vector3();
  const tmpCamDir = new THREE.Vector3();
  const cameraQuat = new THREE.Quaternion();
  const dummy = new THREE.Object3D();

  const api = {
    group,
    items,
    hits,
    compact,
    eggRadius: compact ? 3.62 : 5.7,
    eggRadiusX: compact ? 3.62 : 5.7,
    eggY: compact ? 9.0 : 8.9,
    focusedIndex: -1,
    eggActive: false,
    ring,
    ringMaterial,
    baseScale: 1,
    setViewport(width, height = 1) {
      const landscape = width / Math.max(1, height) > 2.0;
      // Short landscape screens use the condensed ring/card geometry as well:
      // a wide halo of eight tiny cards looks wrong when the cards grow 25%.
      this.compact = width < 780 || landscape;
      this.baseScale = width < 780 ? 0.8 : 1;
      this.landscape = landscape;
    },
    setEnvironment(env) {
      for (const item of items) {
        item.frameMaterial.envMap = env;
        item.frameMaterial.needsUpdate = true;
      }
    },
    getPhotoPose(index) {
      const item = items[index];
      if (!item) return null;
      return {
        position: item.group.position.clone(),
        normal: item.outward.clone(),
        title: item.data.title,
        date: item.data.date,
        note: item.data.note,
        index,
      };
    },
    focus(index) {
      this.focusedIndex = index;
      items.forEach((item, i) => {
        const isTarget = i === index;
        item.focusTarget = isTarget ? 1 : 0;
        item.focusDelay = isTarget ? 0 : Math.abs(i - index) * 0.03;
        item.dimTarget = isTarget ? 1 : 0.02;
      });
    },
    clearFocus() {
      this.focusedIndex = -1;
      for (const item of items) {
        item.focusTarget = 0;
        item.focusDelay = 0.04 * item.index;
        item.dimTarget = 1;
      }
    },
    setHover(index) {
      items.forEach((item, i) => {
        item.hoverTarget = i === index ? 1 : 0;
      });
    },
    enterEgg() {
      this.eggActive = true;
      this.eggRadius = this.compact ? 3.62 : 5.7;
      // Landscape needs a wider halo so the eight cards use the horizontal
      // canvas instead of clustering into a pendant in the middle.
      this.eggRadiusX = this.landscape ? this.eggRadius * 1.55 : this.eggRadius;
      this.eggY = this.compact ? 9.0 : 8.9;
      this.eggTilt = this.compact ? 0.64 : 0.4;
      ring.rotation.x = Math.PI / 2 + this.eggTilt;
      ringGlow.rotation.x = Math.PI / 2 + this.eggTilt;
      const ringScaleX = this.eggRadiusX / 5.0;
      const ringScaleY = this.eggRadius / 5.0;
      ring.scale.set(ringScaleX, ringScaleY, 1);
      ringGlow.scale.set(ringScaleX, ringScaleY, 1);
      ring.position.y = this.eggY;
      ringGlow.position.y = this.eggY;
      layoutBeads(this.eggRadius, this.eggY, this.eggTilt, this.eggRadiusX);
      ring.visible = true;
      ringGlow.visible = true;
      ringBeads.visible = true;
      items.forEach((item, i) => {
        item.eggTarget = 1;
        item.eggDelay = 0.06 * i;
        item.focusTarget = 0;
        item.dimTarget = 1;
      });
    },
    exitEgg() {
      this.eggActive = false;
      items.forEach((item, i) => {
        item.eggTarget = 0;
        item.eggDelay = 0.04 * (items.length - i);
      });
    },
    update(dt, elapsed, camera) {
      const camPos = camera.position;

      // thread and band recede when the photos take off, the halo ring takes over
      let maxEgg = 0;
      let maxFocus = 0;
      for (const item of items) {
        maxEgg = Math.max(maxEgg, item.eggW);
        maxFocus = Math.max(maxFocus, item.focusW);
      }
      ringMaterial.opacity = this.eggActive ? clamp(maxEgg * 0.55, 0, 0.6) : 0;
      ringGlowMaterial.opacity = this.eggActive ? clamp(maxEgg * 0.16, 0, 0.2) : 0;
      beadMaterial.opacity = this.eggActive ? clamp(maxEgg * 0.85, 0, 0.9) : 0;
      ring.visible = ringMaterial.opacity > 0.01;
      ringGlow.visible = ringGlowMaterial.opacity > 0.01;
      ringBeads.visible = beadMaterial.opacity > 0.01;
      thread.material.opacity = clamp(1 - maxEgg * 0.85 - maxFocus * 1.0, 0, 1);
      glowThread.material.opacity = clamp(0.15 - maxEgg * 0.09 - maxFocus * 0.15, 0, 0.15);
      band.material.opacity = clamp(0.96 - maxEgg * 0.96 - maxFocus * 0.96, 0, 0.96);
      band.mesh.visible = band.material.opacity > 0.01;
      edgeThreadA.material.opacity = band.material.opacity * 0.92;
      edgeThreadB.material.opacity = band.material.opacity * 0.92;

      // Cards on the far side of the tree should not survive as bright slivers
      // at the silhouette. They shrink away behind the trunk and grow back as
      // the orbit brings them around.
      tmpCamDir.set(camPos.x, 0, camPos.z);
      if (tmpCamDir.lengthSq() < 1e-4) tmpCamDir.set(0, 0, 1);
      tmpCamDir.normalize();

      for (const item of items) {
        if (item.focusDelay > 0) item.focusDelay -= dt;
        if (item.eggDelay > 0) item.eggDelay -= dt;

        const fTarget = item.focusDelay > 0 ? item.focusW : item.focusTarget;
        const eTarget = item.eggDelay > 0 ? item.eggW : item.eggTarget;

        item.focusW = damp(item.focusW, fTarget, 7, dt);
        item.eggW = damp(item.eggW, eTarget, 5, dt);
        item.dimW = damp(item.dimW, item.dimTarget, 5, dt);
        item.hover = damp(item.hover, item.hoverTarget, 8, dt);

        const facing = item.outward.x * tmpCamDir.x + item.outward.z * tmpCamDir.z;
        const backTarget = this.eggActive ? 1 : clamp((facing + 0.16) / 0.14, 0, 1);
        item.backW = damp(item.backW, backTarget, 6, dt);

        const focusW = item.focusW;
        const eggWItem = item.eggW;

        // base pose with a slow, breathing sway
        const swayY = Math.sin(elapsed * 0.55 + item.phase) * 0.012;
        const swayTilt = Math.sin(elapsed * 0.7 + item.phase) * 0.016;
        tmpPos.copy(item.basePosition);
        tmpPos.y += swayY;

        if (focusW > 0.001) {
          tmpPos.addScaledVector(item.outward, 0.42 * focusW);
          tmpPos.y += 0.12 * focusW;
        }

        if (eggWItem > 0.001) {
          // A slowly turning, tilted halo. Front cards fall low around the tree,
          // back cards rise above the star, so the group reads as a ring in
          // depth rather than a filmstrip, and nobody covers the star.
          const tilt = this.eggTilt;
          const a = (item.index / items.length) * Math.PI * 2 + 0.32 + Math.sin(elapsed * 0.1) * 0.035;
          tmpRing.set(
            Math.cos(a) * this.eggRadiusX,
            this.eggY - Math.sin(a) * this.eggRadius * Math.sin(tilt),
            Math.sin(a) * this.eggRadius * Math.cos(tilt),
          );
          tmpPos.lerp(tmpRing, easeInOutCubic(eggWItem));
        }

        item.group.position.copy(tmpPos);

        // Every card keeps its place in space but turns most of the way toward
        // the viewer. Pure radial cards were seen edge-on from most angles,
        // which read as floating gold slabs rather than photographs.
        dummy.position.copy(tmpPos);
        dummy.up.set(0, 1, 0);
        dummy.lookAt(camPos.x, camPos.y, camPos.z);
        cameraQuat.copy(dummy.quaternion);

        const billboard = clamp(0.64 + focusW * 0.36 + eggWItem * 0.36, 0, 1);
        tmpQuat.copy(item.baseQuaternion).slerp(cameraQuat, billboard);

        tmpEuler.set(0, swayTilt * 0.5, swayTilt);
        tmpQuatDelta.setFromEuler(tmpEuler);
        tmpQuat.multiply(tmpQuatDelta);

        item.group.quaternion.copy(tmpQuat);

        const focusScale = this.compact ? 0.26 : 0.14;
        const eggScale = this.compact ? 0.1 : 0.22;
        const scale = this.baseScale * (1 + focusScale * focusW + eggWItem * eggScale + item.hover * 0.018);
        item.group.scale.setScalar(scale * (0.001 + 0.999 * item.backW));

        const dim = item.dimW;
        item.photoMaterial.color.copy(item.photoBaseColor).multiplyScalar(dim);
        item.backMaterial.color.copy(item.backBaseColor).multiplyScalar(dim);
        item.frameMaterial.color.copy(item.frameBaseColor).multiplyScalar(dim);
        item.frameMaterial.emissiveIntensity = 0.45 * dim;
        item.glowMaterial.opacity =
          (0.12 + item.hover * 0.16 + focusW * 0.18 + eggWItem * 0.12) * dim * item.backW;
        item.glow.scale.setScalar(2.1 + focusW * 0.3);

        // A nearly-black card still reads as a rectangular hole against the
        // tree in focus mode. Once it has dimmed below the point of being
        // legible, take it out of the render entirely.
        item.group.visible = dim > 0.055;
      }
    },
    dispose() {
      frameGeometry.dispose();
      photoGeometry.dispose();
      backGeometry.dispose();
      ringGeometry.dispose();
      ringMaterial.dispose();
      ringGlowGeometry.dispose();
      ringGlowMaterial.dispose();
      beadGeometry.dispose();
      beadMaterial.dispose();
      thread.geometry.dispose();
      thread.material.dispose();
      glowThread.geometry.dispose();
      glowThread.material.dispose();
      band.geometry.dispose();
      band.material.dispose();
      edgeThreadA.geometry.dispose();
      edgeThreadA.material.dispose();
      edgeThreadB.geometry.dispose();
      edgeThreadB.material.dispose();
      glowTexture.dispose();
      for (const item of items) {
        item.frameMaterial.dispose();
        item.photoMaterial.dispose();
        item.backMaterial.dispose();
        item.backTexture.dispose();
        item.glowMaterial.dispose();
        item.texture?.dispose();
      }
      for (const hit of hits) {
        hit.material.dispose();
      }
    },
  };


  return api;
}

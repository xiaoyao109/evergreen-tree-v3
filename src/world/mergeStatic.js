import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merge static child meshes that share one material into a single draw call.
 *
 * The cabin and gift pile are built from many small boxes so they read as real
 * carpentry and folded paper, but each box was a separate draw. On a phone that
 * is pure overhead: none of these pieces moves. This helper bakes their local
 * transforms into the group's space and keeps one mesh per material + render
 * order. Sprites, instancing, skinned meshes and morph targets are left alone.
 */
export function mergeStaticByMaterial(root, { name = 'merged-static' } = {}) {
  if (!root) return 0;
  root.updateWorldMatrix(true, true);

  const inverseRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const removable = [];

  root.traverse((object) => {
    if (!object.isMesh || object.isInstancedMesh || object.isSkinnedMesh) return;
    if (Array.isArray(object.material) || !object.material) return;
    if (object.morphTargetInfluences?.length) return;
    if (object.userData?.noStaticMerge) return;

    const geometry = object.geometry;
    if (!geometry?.attributes?.position) return;
    const material = object.material;
    // Keep transparent objects that are sorted against different layers apart;
    // a single renderOrder bucket is still safe to merge.
    const key = [
      material.uuid,
      object.renderOrder,
      geometry.index ? 'indexed' : 'plain',
    ].join('|');

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material, renderOrder: object.renderOrder, geometries: [], objects: [], castShadow: false, receiveShadow: false };
      buckets.set(key, bucket);
    }

    const clone = geometry.clone();
    const local = new THREE.Matrix4().multiplyMatrices(inverseRoot, object.matrixWorld);
    clone.applyMatrix4(local);
    if (!clone.attributes.normal) clone.computeVertexNormals();
    bucket.geometries.push(clone);
    bucket.objects.push(object);
    bucket.castShadow ||= object.castShadow;
    bucket.receiveShadow ||= object.receiveShadow;
  });

  let mergedCount = 0;
  for (const bucket of buckets.values()) {
    if (bucket.geometries.length < 2) {
      bucket.geometries.forEach((geometry) => geometry.dispose());
      continue;
    }
    const merged = mergeGeometries(bucket.geometries, false);
    bucket.geometries.forEach((geometry) => geometry.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.name = `${name}-${mergedCount}`;
    mesh.renderOrder = bucket.renderOrder;
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.frustumCulled = false;
    root.add(mesh);
    removable.push(...bucket.objects);
    mergedCount += 1;
  }

  // Remove only after every bucket has been built: the transform of one child
  // must not be affected by removing an earlier sibling. Buckets that failed
  // to merge keep their originals, so a missing attribute can never erase a
  // part of the cabin.
  if (mergedCount > 0) {
    for (const object of removable) {
      if (object.parent) object.parent.remove(object);
    }
  }
  return mergedCount;
}

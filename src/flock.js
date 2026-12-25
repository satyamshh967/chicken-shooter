// Draws all chickens together: one draw call per kind of part instead of one per part, and simpler birds further away.
import * as THREE from 'three';
import { Q } from './quality.js';

const ROOM = 64; // most of one kind of part at once
const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); // is not seen, but throws a shadow
const FLIP = new THREE.Matrix4().makeScale(-1, 1, 1);

export function makeFlock(scene) {
  const batches = new Map(), view = new THREE.Frustum(), around = new THREE.Sphere(), m = new THREE.Matrix4(), eye = new THREE.Vector3();
  const add = (geometry, material, matrix) => {
    const mirrored = matrix.determinant() < 0, key = `${geometry.id} ${material.id} ${mirrored}`;
    let b = batches.get(key);
    if (!b) {
      batches.set(key, (b = new THREE.InstancedMesh(geometry, material, ROOM)));
      b.count = 0;
      b.frustumCulled = false;
      b.castShadow = material === ghost;
      b.receiveShadow = !b.castShadow && Q.shadow > 0;
      if (mirrored) b.applyMatrix4(FLIP); // three.js turns a mirrored mesh inside out correctly, but not a mirrored instance
      scene.add(b);
    }
    if (b.count === ROOM) return;
    b.setMatrixAt(b.count++, mirrored ? m.multiplyMatrices(FLIP, matrix) : matrix);
    b.instanceMatrix.needsUpdate = true;
  };
  // Without shadows, a soft dark spot still shows where a bird stands.
  let spots;
  if (!Q.shadow) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 32;
    const soft = g.createRadialGradient(16, 16, 2, 16, 16, 16);
    soft.addColorStop(0, 'rgba(0,0,0,.8)'); soft.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = soft; g.fillRect(0, 0, 32, 32);
    spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }), ROOM);
    spots.frustumCulled = false;
    scene.add(spots);
  }
  return (birds, camera) => {
    for (const b of batches.values()) b.count = 0;
    if (spots) spots.count = 0;
    view.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    eye.setFromMatrixPosition(camera.matrixWorld);
    for (const { root, parts, flies, y = root.position.y } of birds) {
      if (!parts) continue;
      const { x, z } = root.position, s = root.scale.y, far = Math.hypot(x - eye.x, root.position.y - eye.y, z - eye.z);
      around.set(around.center.set(x, root.position.y + s, z), 1.7 * s);
      const seen = view.intersectsSphere(around), k = Q.birds.findIndex(([, reach]) => far < reach * s);
      for (const part of parts) {
        if (part.alone) part.geometry = part.looks[k];
        else if (seen) add(part.looks[k], part.material, part.matrixWorld);
        if (part.castShadow && !part.alone) add(part.looks.at(-1), ghost, part.matrixWorld);
      }
      if (seen && spots && !flies && spots.count < ROOM) { spots.setMatrixAt(spots.count++, m.makeScale(s, 1, s).setPosition(x, y + 0.03, z)); spots.instanceMatrix.needsUpdate = true; }
    }
  };
}

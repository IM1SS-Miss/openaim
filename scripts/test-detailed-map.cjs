const { test } = require('node:test');
const assert = require('node:assert/strict');

async function fixture() {
  const THREE = await import('../app/studio/vendor/three.module.js');
  const { rewrap } = await import('../app/studio/detailed-map.js');
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const uv = new Float32Array([1,2,3,4, 5,6,7,8, 9,10,11,12, 13,14,15,16]);
  geo.setAttribute('lmXform', new THREE.InstancedBufferAttribute(uv, 4));
  geo.setAttribute('alMat', new THREE.InstancedBufferAttribute(new Uint8Array([21,22,31,32]), 2, true, 2));
  const source = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 4);
  for (let i = 0; i < 4; i++) {
    source.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 2, 0, 0));
    source.setColorAt(i, new THREE.Color(i / 4, 0, 0));
  }
  const clip = x => ({ outsideShare: () => 0, far: xx => !x.includes(xx) });
  return { rewrap, source, geo, clip };
}

test('Studio keeps per-instance light, tint and material paired after removing the first and third copy', async () => {
  const { source, geo, clip, rewrap } = await fixture();
  const [mesh] = (await rewrap(source, clip([2,6]))).children;
  assert.equal(mesh.count, 2);
  assert.equal(mesh.instanceMatrix.count, 2);
  assert.equal(mesh.instanceMatrix.array[12], 2);
  assert.equal(mesh.instanceMatrix.array[28], 6);
  assert.deepEqual([...mesh.instanceColor.array], [0.25,0,0, 0.75,0,0]);
  assert.deepEqual([...mesh.geometry.attributes.lmXform.array], [5,6,7,8, 13,14,15,16]);
  const slot = mesh.geometry.attributes.alMat;
  assert.deepEqual([...slot.array], [21,22,31,32]);
  assert.equal(slot.normalized, true);
  assert.equal(slot.meshPerAttribute, 1);
  assert.ok(slot.array instanceof Uint8Array);
  assert.equal(mesh.material, source.material);
  assert.equal(mesh.geometry.index, geo.index);
  assert.equal(mesh.geometry.attributes.position, geo.attributes.position);
  assert.deepEqual(mesh.geometry.groups, geo.groups);
  assert.equal(geo.attributes.lmXform.count, 4);
  assert.equal(geo.attributes.lmXform.array[0], 1);
  assert.equal(geo.attributes.alMat.meshPerAttribute, 2);
  assert.equal(source.count, 4);
});

test('independent crops of a shared geometry cannot overwrite each other or the unfiltered preview', async () => {
  const { source, geo, clip, rewrap } = await fixture();
  const [first] = (await rewrap(source, clip([6]))).children;
  const [other] = (await rewrap(source, clip([0,4]))).children;
  const [all] = (await rewrap(source, null)).children;
  assert.deepEqual([...first.geometry.attributes.lmXform.array], [13,14,15,16]);
  assert.deepEqual([...other.geometry.attributes.lmXform.array], [1,2,3,4, 9,10,11,12]);
  assert.equal(all.geometry, geo);
  assert.equal(all.instanceMatrix, source.instanceMatrix);
  assert.equal((await rewrap(source, clip([]))).children.length, 0);
});

test('unlit geometry without per-instance attributes remains shared when cropped', async () => {
  const { source, geo, clip, rewrap } = await fixture();
  geo.deleteAttribute('lmXform');
  geo.deleteAttribute('alMat');
  const [mesh] = (await rewrap(source, clip([2]))).children;
  assert.equal(mesh.geometry, geo);
  assert.equal(mesh.count, 1);
});

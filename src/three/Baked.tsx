// Menggabungkan benda diam yang bahannya sama menjadi satu mesh, supaya GPU HP cukup menggambar sekali.
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { type BufferGeometry, type Group, Matrix4, Mesh, type MeshPhysicalMaterial } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Hanya untuk isi yang tidak berubah setelah muncul. Benda dengan `userData.live` dilewati. */
export function Baked({ children }: { children: ReactNode }) {
  const root = useRef<Group>(null);
  useLayoutEffect(() => {
    const group = root.current!;
    group.updateWorldMatrix(true, true);
    const toLocal = new Matrix4().copy(group.matrixWorld).invert();
    const buckets = new Map<string, Mesh[]>();
    group.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || (m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh || m.userData.live || !m.visible || Array.isArray(m.material)) return;
      const mat = m.material as MeshPhysicalMaterial;
      if (!mat.isMeshStandardMaterial || mat.transparent || !mat.visible || (mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0)) return;
      const key = [mat.type, mat.color.getHex(), mat.roughness, mat.metalness, mat.clearcoat ?? 0, mat.map?.uuid, mat.side, m.castShadow, m.receiveShadow].join('|');
      let list = buckets.get(key);
      if (!list) buckets.set(key, (list = []));
      list.push(m);
    });
    const merged: Mesh[] = [];
    const hidden: Mesh[] = [];
    buckets.forEach((list) => {
      if (list.length < 2) return;
      const parts: BufferGeometry[] = list.map((m) => {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.clearGroups();
        return g.applyMatrix4(new Matrix4().multiplyMatrices(toLocal, m.matrixWorld));
      });
      const geometry = mergeGeometries(parts);
      parts.forEach((g) => g.dispose());
      if (!geometry) return;
      const mesh = new Mesh(geometry, list[0].material);
      mesh.castShadow = list[0].castShadow;
      mesh.receiveShadow = list[0].receiveShadow;
      mesh.raycast = () => {};
      group.add(mesh);
      merged.push(mesh);
      list.forEach((m) => { m.visible = false; hidden.push(m); });
    });
    return () => {
      merged.forEach((m) => { group.remove(m); m.geometry.dispose(); });
      hidden.forEach((m) => { m.visible = true; });
    };
  }, []); // cukup sekali; pemanggil memberi `key` baru bila isinya berganti
  return <group ref={root}>{children}</group>;
}

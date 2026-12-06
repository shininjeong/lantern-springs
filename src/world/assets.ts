import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mediaUrl } from "../lib/mediaUrl";
import { RAPIER, type World } from "../core/physics";

export interface ColShape {
  shape: "box" | "cyl";
  size: THREE.Vector3; // 전체 크기
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

export interface Template {
  object: THREE.Object3D; // 화면용 (충돌 노드 제거됨)
  cols: ColShape[];
}

export type Templates = Record<string, Template>;

// GLB 하나(village.v3.glb)에서 모델 틀과 충돌 상자를 꺼냄
export async function loadTemplates(onProgress?: (ratio: number) => void): Promise<Templates> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(mediaUrl("models/village.v3.glb"), (e) => {
    if (e.total) onProgress?.(e.loaded / e.total);
  });
  const out: Templates = {};
  for (const node of [...gltf.scene.children]) {
    const cols: ColShape[] = [];
    for (const child of [...node.children]) {
      const kind = child.userData?.collider as "box" | "cyl" | undefined;
      if (kind) {
        cols.push({ shape: kind, size: child.scale.clone(), pos: child.position.clone(), quat: child.quaternion.clone() });
        node.remove(child);
      }
    }
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat.name === "glow") {
        mat.emissive = new THREE.Color(0xffa04a);
        mat.emissiveIntensity = 2.6;
        mesh.castShadow = false;
      }
      if (mat.name === "spirit") {
        mat.emissive = new THREE.Color(0xffe6b0);
        mat.emissiveIntensity = 1.1;
        mesh.castShadow = false;
      }
      if (mat.name === "water") {
        mat.transparent = true;
        mat.opacity = 0.8;
        mesh.castShadow = false;
      }
    });
    node.position.set(0, 0, 0);
    out[node.name] = { object: node, cols };
  }
  return out;
}

// 고정된 물체의 충돌 상자를 물리 세계에 추가
export function addStaticColliders(world: World, tpl: Template, position: THREE.Vector3, yaw: number, body?: RAPIER.RigidBody) {
  const rb = body ?? world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const created: RAPIER.Collider[] = [];
  for (const c of tpl.cols) {
    const p = c.pos.clone().applyQuaternion(q).add(position);
    const r = q.clone().multiply(c.quat);
    const desc =
      c.shape === "cyl"
        ? RAPIER.ColliderDesc.cylinder(c.size.y / 2, c.size.x / 2)
        : RAPIER.ColliderDesc.cuboid(c.size.x / 2, c.size.y / 2, c.size.z / 2);
    desc.setTranslation(p.x, p.y, p.z).setRotation({ x: r.x, y: r.y, z: r.z, w: r.w }).setFriction(0.8);
    created.push(world.createCollider(desc, rb));
  }
  return { body: rb, colliders: created };
}

// 같은 모델을 여러 개 놓을 때: 그리기 묶음(Instanced) + 충돌 상자
export function instanced(
  tpl: Template,
  placements: { pos: THREE.Vector3; yaw: number; scale?: number }[],
  world?: World,
) {
  tpl.object.updateMatrixWorld(true);
  const group = new THREE.Group();
  const meshes: THREE.InstancedMesh[] = [];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  tpl.object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, placements.length);
    inst.castShadow = mesh.castShadow;
    inst.receiveShadow = true;
    placements.forEach((p, i) => {
      q.setFromAxisAngle(up, p.yaw);
      const s = p.scale ?? 1;
      m4.compose(p.pos, q, new THREE.Vector3(s, s, s));
      m4.multiply(mesh.matrixWorld); // 틀 안에서의 위치
      inst.setMatrixAt(i, m4);
    });
    inst.computeBoundingSphere();
    meshes.push(inst);
    group.add(inst);
  });
  if (world && tpl.cols.length) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    for (const p of placements) addStaticColliders(world, tpl, p.pos, p.yaw, body);
  }
  return { group, meshes, setCount: (n: number) => meshes.forEach((m) => (m.count = Math.min(n, placements.length))) };
}

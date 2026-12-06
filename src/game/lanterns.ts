import * as THREE from "three/webgpu";
import type { Templates } from "../world/assets";
import { LANTERN_SPOTS, groundHeight } from "../world/layout";
import type { Play } from "./play";

export const LANTERN_COUNT = LANTERN_SPOTS.length; // 서버 MAX_LANTERNS(15) 와 같아야 함
export const LANTERN_BONUS_MS = 1000;

// 떠다니는 등불: 물리 몸체 없이 거리로만 검사 (가볍고, 부딪혀 멈추는 일이 없게)
let lanternMat: THREE.MeshStandardMaterial | null = null;

export class Lanterns {
  collected = 0;
  onCollect?: (pos: THREE.Vector3, count: number) => void;
  private items: { mesh: THREE.Object3D; base: THREE.Vector3; taken: boolean }[] = [];
  private play: Play;

  constructor(tpl: Templates, play: Play) {
    this.play = play;
    LANTERN_SPOTS.forEach(([x, z], i) => {
      const mesh = tpl.float_lantern.object.clone();
      mesh.traverse((o) => {
        o.castShadow = false;
        const m = o as THREE.Mesh;
        const mat = m.isMesh ? (m.material as THREE.MeshStandardMaterial) : null;
        if (mat?.name === "glow") {
          // 거리 등불과 구별되게 더 붉은 주황빛
          lanternMat ??= Object.assign(mat.clone(), { emissive: new THREE.Color(0xff5a14), emissiveIntensity: 1.7 });
          m.material = lanternMat;
        }
      });
      const base = new THREE.Vector3(x, groundHeight(x, z) + 1.7, z);
      mesh.position.copy(base);
      mesh.rotation.y = i;
      play.scene.add(mesh);
      this.items.push({ mesh, base, taken: false });
    });
  }

  get remaining() {
    return this.items.filter((it) => !it.taken).map((it) => it.base);
  }

  reset() {
    this.collected = 0;
    for (const it of this.items) {
      it.taken = false;
      it.mesh.visible = true;
      it.mesh.scale.setScalar(1);
    }
  }

  update(dt: number, t: number) {
    const P = this.play;
    const me = P.driving ? P.rickshaw.position : P.player.feet;
    const reach = (P.driving ? 2.6 : 1.5) * P.perk.reach;
    this.items.forEach((it, i) => {
      if (it.taken) {
        // 모으면 작아지며 위로 사라짐
        if (it.mesh.visible) {
          it.mesh.position.y += dt * 3;
          it.mesh.scale.multiplyScalar(Math.max(0, 1 - dt * 4));
          if (it.mesh.scale.x < 0.05) it.mesh.visible = false;
        }
        return;
      }
      it.mesh.position.y = it.base.y + Math.sin(t * 1.6 + i) * 0.18;
      it.mesh.rotation.y += dt * 0.6;
      if (!P.running) return;
      const dx = me.x - it.base.x, dz = me.z - it.base.z;
      if (dx * dx + dz * dz < reach * reach && Math.abs(me.y + 1 - it.mesh.position.y) < 3) {
        it.taken = true;
        this.collected++;
        this.onCollect?.(it.mesh.position.clone(), this.collected);
      }
    });
  }
}

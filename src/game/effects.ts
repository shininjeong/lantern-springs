import * as THREE from "three/webgpu";

// 불꽃·반짝이: 작은 빛 조각 400개를 한 번에 그림 (InstancedMesh, 그리기 1번)
// WebGPU 는 점(Points) 크기를 못 키워서 작은 팔면체를 씀. WebGL2 에서도 똑같이 동작.
const MAX = 400;

interface Spark {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  max: number;
  size: number;
  gravity: number;
}

export class Effects {
  private mesh: THREE.InstancedMesh;
  private sparks: Spark[] = [];
  private next = 0;
  private queue: { at: number; fn: () => void }[] = [];
  private time = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  onBoom?: () => void;

  constructor(scene: THREE.Object3D) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), mat, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color();
    for (let i = 0; i < MAX; i++) {
      this.sparks.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, max: 1, size: 0.1, gravity: 0 });
      this.mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
      this.mesh.setColorAt(i, c.setHex(0xffffff));
    }
    scene.add(this.mesh);
  }

  // 한 점에서 사방으로 튀는 빛
  burst(at: THREE.Vector3, color: number, count: number, speed: number, opts: { life?: number; size?: number; gravity?: number; up?: number } = {}) {
    const c = new THREE.Color(color);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const sp = this.sparks[i];
      const dir = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
      if (dir.lengthSq() < 0.01) dir.set(0, 1, 0);
      dir.normalize();
      sp.pos.copy(at);
      sp.vel.copy(dir).multiplyScalar(speed * (0.6 + Math.random() * 0.4));
      sp.vel.y += opts.up ?? 0;
      sp.max = sp.life = (opts.life ?? 1.2) * (0.7 + Math.random() * 0.5);
      sp.size = (opts.size ?? 0.12) * (0.7 + Math.random() * 0.6);
      sp.gravity = opts.gravity ?? 3;
      this.mesh.setColorAt(i, new THREE.Color().setHSL(hsl.h + (Math.random() - 0.5) * 0.06, hsl.s, Math.min(0.7, hsl.l + Math.random() * 0.12)));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  // 손님이 탕에 들어갈 때: 금빛 반짝이가 솟아오름
  welcome(at: THREE.Vector3, stars: number) {
    const p = at.clone();
    p.y += 1.2;
    this.burst(p, 0xffd27a, 24 + stars * 12, 3.5, { life: 1.4, size: 0.1, gravity: -1.5, up: 1.5 });
    this.burst(p, 0xfff4d6, 16, 1.6, { life: 1.8, size: 0.07, gravity: -0.8 });
  }

  // 등불을 모았을 때
  pop(at: THREE.Vector3) {
    this.burst(at, 0xff9a3d, 22, 3, { life: 0.8, size: 0.09, gravity: 2 });
  }

  // 마지막 손님: 밤하늘 불꽃놀이 (3.5초 동안 9발)
  fireworks(center: THREE.Vector3) {
    const colors = [0xff5a5a, 0xffd25a, 0x6ad1ff, 0xb68cff, 0x7dff9a, 0xff9ad5];
    for (let k = 0; k < 9; k++) {
      this.queue.push({
        at: this.time + k * 0.4 + Math.random() * 0.15,
        fn: () => {
          const p = new THREE.Vector3(center.x + (Math.random() - 0.5) * 34, center.y + 16 + Math.random() * 10, center.z + (Math.random() - 0.5) * 14);
          const col = colors[Math.floor(Math.random() * colors.length)];
          this.burst(p, col, 50, 10, { life: 1.7, size: 0.32, gravity: 2.5 });
          this.burst(p, 0xffffff, 10, 4, { life: 0.9, size: 0.14, gravity: 1 });
          this.onBoom?.();
        },
      });
    }
  }

  update(dt: number) {
    this.time += dt;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i].at <= this.time) {
        const job = this.queue[i];
        this.queue.splice(i, 1);
        job.fn();
      }
    }
    let any = false;
    for (let i = 0; i < MAX; i++) {
      const sp = this.sparks[i];
      if (sp.life <= 0) continue;
      any = true;
      sp.life -= dt;
      sp.vel.y -= sp.gravity * dt;
      sp.vel.multiplyScalar(1 - Math.min(0.9, 1.6 * dt));
      sp.pos.addScaledVector(sp.vel, dt);
      const k = Math.max(0, sp.life / sp.max);
      this.s.setScalar(sp.life > 0 ? sp.size * (0.3 + 0.7 * k) : 0);
      this.m.compose(sp.pos, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    if (any || this.mesh.visible) this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = any;
  }
}

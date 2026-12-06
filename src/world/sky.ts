import * as THREE from "three/webgpu";
import { QUALITY_PRESETS, type Quality } from "../lib/quality";

// 밤하늘(그라데이션 돔 + 별 + 달)과 빛(하늘빛·달빛·근처 등불의 실제 빛)
export class NightSky {
  root = new THREE.Group();
  moon: THREE.DirectionalLight;
  private lights: THREE.PointLight[] = [];
  private lanterns: THREE.Vector3[];
  private retarget = 0;

  constructor(lanterns: THREE.Vector3[]) {
    this.lanterns = lanterns;

    // 하늘 돔
    const dome = new THREE.SphereGeometry(380, 24, 12);
    const top = new THREE.Color(0x060a1f), horizon = new THREE.Color(0x2a2448), glow = new THREE.Color(0x5a3a4a);
    const pos = dome.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const h = pos.getY(i) / 380;
      c.copy(horizon).lerp(top, Math.min(1, Math.max(0, h * 1.6)));
      if (h < 0.12) c.lerp(glow, (0.12 - Math.max(h, -0.1)) * 3);
      cols.set([c.r, c.g, c.b], i * 3);
    }
    dome.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    const sky = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -10;
    this.root.add(sky);

    // 별
    const starPos: number[] = [];
    for (let i = 0; i < 700; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.random() * 0.9 + 0.08;
      const r = 360;
      starPos.push(Math.cos(u) * Math.cos(v * 1.4) * r, Math.sin(v * 1.4) * r, Math.sin(u) * Math.cos(v * 1.4) * r);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
    this.root.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.6, sizeAttenuation: false, fog: false })));

    // 달
    const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff1cf, fog: false }));
    moonMesh.position.set(-150, 170, -230);
    this.root.add(moonMesh);

    // 빛
    this.root.add(new THREE.HemisphereLight(0x5a6cb0, 0x2a2018, 1.9));
    this.root.add(new THREE.AmbientLight(0x4a4560, 0.9));
    this.moon = new THREE.DirectionalLight(0xb9c8ff, 1.4);
    this.moon.position.set(-40, 60, -50);
    this.moon.castShadow = true;
    const cam = this.moon.shadow.camera;
    cam.left = cam.bottom = -40;
    cam.right = cam.top = 40;
    cam.near = 1;
    cam.far = 200;
    this.moon.shadow.bias = -0.0006;
    this.root.add(this.moon, this.moon.target);
    for (let i = 0; i < 8; i++) {
      const l = new THREE.PointLight(0xffa04a, 18, 16, 1.6);
      l.visible = false;
      this.lights.push(l);
      this.root.add(l);
    }
  }

  setQuality(q: Quality) {
    const p = QUALITY_PRESETS[q];
    this.moon.castShadow = p.shadows;
    this.moon.shadow.mapSize.setScalar(p.shadowMapSize);
    this.moon.shadow.map?.dispose();
    this.moon.shadow.map = null;
    this.lights.forEach((l, i) => (l.visible = i < p.pointLights));
    this.retarget = 0;
  }

  // 그림자 상자와 등불 빛을 플레이어 근처로 옮김
  update(dt: number, focus: THREE.Vector3) {
    this.moon.target.position.copy(focus);
    this.moon.position.copy(focus).add(new THREE.Vector3(-40, 60, -50));
    this.retarget -= dt;
    if (this.retarget > 0) return;
    this.retarget = 0.5;
    const active = this.lights.filter((l) => l.visible);
    if (!active.length) return;
    const near = [...this.lanterns].sort((a, b) => a.distanceToSquared(focus) - b.distanceToSquared(focus)).slice(0, active.length);
    active.forEach((l, i) => near[i] && l.position.copy(near[i]).add(new THREE.Vector3(0, -0.2, 0)));
  }
}

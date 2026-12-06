import * as THREE from "three/webgpu";
import { RAPIER, type Physics } from "../core/physics";
import type { Templates } from "../world/assets";
import { BATHS, FERRY, GUEST_ORDER, groundHeight, type BathId } from "../world/layout";
import type { Baths } from "./baths";
import type { Play } from "./play";
import { SEAT_LOCAL } from "../vehicle/rickshaw";

type State = "waiting" | "boarding" | "riding" | "alighting" | "atDoor" | "entering" | "served";

interface Guest {
  index: number;
  bath: BathId;
  name: string;
  mesh: THREE.Object3D;
  marker: THREE.Sprite;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  state: State;
  t: number; // 현재 동작 진행 (0~1)
  from: THREE.Vector3;
  to: THREE.Vector3;
  pos: THREE.Vector3;
  heading: number;
}

export interface RunEvents {
  onBoard?: () => void;
  onServed?: (count: number, bath: BathId) => void;
  onFinished?: (ms: number) => void;
}

// 손님 5명: 나루터 → (인력거) → 하차 구역 → 문 앞 → 문 안 입장 구역
export class Guests {
  current: Guest | null = null;
  served = 0;
  elapsedMs = 0;
  active = false;
  finished = false;
  private startWall = 0; // 판 시작 시각 (실제 시계)
  private wrongWarned: BathId | null = null;
  private physics: Physics;
  private tpl: Templates;
  private baths: Baths;
  private play: Play;
  private scene: THREE.Object3D;
  private events: RunEvents;

  constructor(physics: Physics, tpl: Templates, baths: Baths, play: Play, scene: THREE.Object3D, events: RunEvents = {}) {
    this.physics = physics;
    this.tpl = tpl;
    this.baths = baths;
    this.play = play;
    this.scene = scene;
    this.events = events;
  }

  start() {
    this.clear();
    this.served = 0;
    this.elapsedMs = 0;
    this.startWall = performance.now();
    this.finished = false;
    this.active = true;
    this.spawn(0);
  }

  stop() {
    this.active = false;
    this.clear();
  }

  get target(): { point: THREE.Vector3; label: string } | null {
    const g = this.current;
    if (!g || !this.active) return null;
    const site = BATHS[g.bath];
    if (g.state === "waiting" || g.state === "boarding") {
      return { point: new THREE.Vector3(FERRY.pickup[0], groundHeight(FERRY.pickup[0], FERRY.pickup[1]), FERRY.pickup[1]), label: "나루터 손님 태우기" };
    }
    if (g.state === "riding") return { point: new THREE.Vector3(site.drop[0], groundHeight(site.drop[0], site.drop[1]), site.drop[1]), label: `${site.name}으로` };
    return { point: this.baths.doors[g.bath].center.clone(), label: `${site.name} 문 열기` };
  }

  private clear() {
    if (this.current) {
      this.scene.remove(this.current.mesh, this.current.marker);
      this.physics.world.removeRigidBody(this.current.body);
      this.current = null;
    }
  }

  private spawn(index: number) {
    const info = GUEST_ORDER[index];
    const mesh = this.tpl.guest.object.clone();
    mesh.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.Material).name === "tint") {
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.color.setHex(info.tint);
        m.material = mat;
      }
    });
    const marker = makeMarker(BATHS[info.bath].short, BATHS[info.bath].color);
    const pos = new THREE.Vector3(FERRY.guestSpawn[0], groundHeight(FERRY.guestSpawn[0], FERRY.guestSpawn[1]), FERRY.guestSpawn[1]);
    const body = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + 0.85, pos.z));
    const collider = this.physics.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.3), body);
    collider.setEnabled(false);
    this.scene.add(mesh, marker);
    this.current = { index, bath: info.bath, name: info.name, mesh, marker, body, collider, state: "waiting", t: 0, from: pos.clone(), to: pos.clone(), pos, heading: Math.PI };
    this.wrongWarned = null;
  }

  private go(g: Guest, state: State, to: THREE.Vector3) {
    g.state = state;
    g.t = 0;
    g.from.copy(g.pos);
    g.to.copy(to);
  }

  update(dt: number) {
    if (!this.active || this.finished) return;
    // 실제 시계로 잼: 화면이 느려지거나 다른 탭에 갔다 와도 서버가 잰 시간과 맞음
    this.elapsedMs = performance.now() - this.startWall;
    const g = this.current;
    if (!g) return;
    const R = this.play.rickshaw;
    const chassis = R.colliders[0];
    const slow = Math.abs(R.speed) < 1.3;
    const hud = this.play.hud;

    switch (g.state) {
      case "waiting":
        g.heading = Math.atan2(R.position.x - g.pos.x, R.position.z - g.pos.z);
        if (this.play.driving && slow && this.baths.inside(this.baths.pickup, chassis)) {
          this.go(g, "boarding", R.toWorld(SEAT_LOCAL));
          hud.toast(`${g.name}이 탔어요 → ${BATHS[g.bath].name}`);
        }
        break;
      case "boarding":
        if (!slow || !this.baths.inside(this.baths.pickup, chassis)) {
          g.state = "waiting"; // 출발해 버리면 다시 기다림
          break;
        }
        g.to.copy(R.toWorld(SEAT_LOCAL));
        if (this.walk(g, dt, 3.5)) {
          g.state = "riding";
          this.events.onBoard?.();
        }
        break;
      case "riding": {
        g.pos.copy(R.toWorld(SEAT_LOCAL));
        g.heading = R.heading;
        if (slow) {
          for (const site of Object.values(BATHS)) {
            if (!this.baths.inside(this.baths.zones[site.id].drop, chassis)) continue;
            if (site.id === g.bath) {
              g.collider.setEnabled(true);
              this.go(g, "alighting", this.baths.zones[g.bath].doorFront);
              hud.toast(`도착! 문을 열어 ${BATHS[g.bath].name}으로 들여보내세요`);
            } else if (this.wrongWarned !== site.id) {
              this.wrongWarned = site.id;
              hud.toast(`여기는 ${site.name}이에요. 이 손님은 ${BATHS[g.bath].name} 손님!`);
            }
          }
        }
        break;
      }
      case "alighting":
        if (this.walk(g, dt, 2.2)) g.state = "atDoor";
        break;
      case "atDoor":
        g.heading = Math.atan2(this.baths.zones[g.bath].inside.x - g.pos.x, this.baths.zones[g.bath].inside.z - g.pos.z);
        if (this.baths.isOpen(g.bath)) this.go(g, "entering", this.baths.zones[g.bath].inside);
        break;
      case "entering":
        this.walk(g, dt, 1.6);
        if (this.baths.inside(this.baths.zones[g.bath].entry, g.collider)) this.serve(g);
        else if (g.t >= 1 && !this.baths.isOpen(g.bath)) this.go(g, "atDoor", this.baths.zones[g.bath].doorFront);
        break;
    }

    if (this.current !== g) return; // 방금 안내 완료되어 사라진 손님
    // 몸체·화면 위치
    g.body.setNextKinematicTranslation({ x: g.pos.x, y: g.pos.y + 0.85, z: g.pos.z });
    g.mesh.position.copy(g.pos);
    if (g.state === "riding") g.mesh.position.y -= 0.35;
    g.mesh.rotation.set(0, g.heading, 0);
    g.marker.position.set(g.pos.x, g.pos.y + 2.6 + Math.sin(this.elapsedMs / 300) * 0.08, g.pos.z);
  }

  // 목표 쪽으로 speed(m/s) 만큼 이동. 도착하면 true
  private walk(g: Guest, dt: number, speed: number) {
    const d = new THREE.Vector3().subVectors(g.to, g.pos);
    const flat = Math.hypot(d.x, d.z);
    const stepLen = speed * dt;
    if (d.length() <= stepLen) {
      g.pos.copy(g.to);
      g.t = 1;
    } else {
      g.pos.addScaledVector(d.normalize(), stepLen);
      g.t = Math.min(0.99, g.t + 0.01);
    }
    if (g.state !== "boarding") g.pos.y = Math.max(g.pos.y, groundHeight(g.pos.x, g.pos.z));
    if (flat > 0.05) g.heading = Math.atan2(g.to.x - g.pos.x, g.to.z - g.pos.z);
    return g.t >= 1;
  }

  private serve(g: Guest) {
    g.state = "served";
    this.served++;
    this.events.onServed?.(this.served, g.bath);
    this.play.hud.toast(`${BATHS[g.bath].name} 손님 안내 완료! (${this.served}/5)`, 2.6);
    this.clear();
    if (this.served >= GUEST_ORDER.length) {
      this.finished = true;
      this.events.onFinished?.(Math.round(this.elapsedMs));
    } else this.spawn(this.served);
  }
}

// 손님 머리 위 표시: 가야 할 탕 글자
function makeMarker(text: string, color: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
  g.beginPath();
  g.arc(64, 64, 56, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = "#1a1205";
  g.stroke();
  g.fillStyle = "#1a1205";
  g.font = "bold 64px Pretendard, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false }));
  s.scale.setScalar(0.9);
  s.renderOrder = 10;
  return s;
}

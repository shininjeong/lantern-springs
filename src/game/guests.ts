import * as THREE from "three/webgpu";
import { RAPIER, type Physics } from "../core/physics";
import type { Templates } from "../world/assets";
import { BATHS, FERRY, groundHeight, type BathId } from "../world/layout";
import { GODS, starsFor, type God } from "../world/gods";
import type { Baths } from "./baths";
import type { Play } from "./play";
import { SEAT_LOCAL } from "../vehicle/rickshaw";

type State = "waiting" | "boarding" | "riding" | "alighting" | "atDoor" | "entering" | "served";

interface Guest {
  index: number;
  bath: BathId;
  name: string;
  god: God;
  patience: number; // 남은 인내심(초)
  hurried: boolean; // "서둘러" 말을 했는지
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
  onBump?: () => void;
  onServed?: (count: number, bath: BathId, stars: number, pos: THREE.Vector3) => void;
  onFinished?: (ms: number) => void;
}

// 손님 5명: 나루터 → (인력거) → 하차 구역 → 문 앞 → 문 안 입장 구역
export class Guests {
  current: Guest | null = null;
  served = 0;
  elapsedMs = 0;
  stars: number[] = []; // 신령마다 받은 별(1~3)
  tips = 0; // 받은 엽전(냥)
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
  private bubble = document.createElement("div");
  private say = document.createElement("div");
  private fill = document.createElement("div");
  private sayTimer = 0;
  private lastVel = new THREE.Vector3();
  private bumpCool = 0;
  private lastPenalty = 0;

  constructor(physics: Physics, tpl: Templates, baths: Baths, play: Play, scene: THREE.Object3D, events: RunEvents = {}) {
    this.physics = physics;
    this.tpl = tpl;
    this.baths = baths;
    this.play = play;
    this.scene = scene;
    this.events = events;
    // 머리 위 말풍선 + 인내심 게이지 (글은 textContent 로만)
    this.bubble.className = "god-bubble";
    this.say.className = "say";
    const gauge = document.createElement("div");
    gauge.className = "gauge";
    this.fill.className = "fill";
    gauge.append(this.fill);
    this.bubble.append(this.say, gauge);
    this.bubble.style.display = "none";
    play.hud.root.append(this.bubble);
  }

  start() {
    this.clear();
    this.served = 0;
    this.stars = [];
    this.tips = 0;
    this.elapsedMs = 0;
    this.lastPenalty = this.play.penaltyMs;
    this.startWall = performance.now();
    this.finished = false;
    this.active = true;
    this.spawn(0);
  }

  stop() {
    this.active = false;
    this.clear();
  }

  get totalStars() {
    return this.stars.reduce((a, b) => a + b, 0);
  }

  private speak(text: string, sec = 3) {
    this.say.textContent = text;
    this.say.style.display = "";
    this.sayTimer = sec;
  }

  get target(): { point: THREE.Vector3; label: string } | null {
    const g = this.current;
    if (!g || !this.active) return null;
    const site = BATHS[g.bath];
    if (g.state === "waiting" || g.state === "boarding") {
      return { point: new THREE.Vector3(FERRY.pickup[0], groundHeight(FERRY.pickup[0], FERRY.pickup[1]), FERRY.pickup[1]), label: "나루터 신령님 태우기" };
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
    this.bubble.style.display = "none";
  }

  private spawn(index: number) {
    const god = GODS[index];
    const mesh = this.tpl[god.model].object.clone();
    const marker = makeMarker(BATHS[god.bath].short, BATHS[god.bath].color);
    const pos = new THREE.Vector3(FERRY.guestSpawn[0], groundHeight(FERRY.guestSpawn[0], FERRY.guestSpawn[1]), FERRY.guestSpawn[1]);
    const body = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + 0.85, pos.z));
    const collider = this.physics.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.3), body);
    collider.setEnabled(false);
    this.scene.add(mesh, marker);
    this.current = {
      index, bath: god.bath, name: god.name, god, patience: god.patience, hurried: false,
      mesh, marker, body, collider, state: "waiting", t: 0, from: pos.clone(), to: pos.clone(), pos, heading: Math.PI,
    };
    this.wrongWarned = null;
    this.say.style.display = "none";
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
          hud.toast(`${g.name}이 타요 (${g.god.mood}) → ${BATHS[g.bath].name}`);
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
          this.lastVel.copy(R.velocity);
          this.speak(g.god.lines.board, 3.5);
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
              hud.toast(`여기는 ${site.name}이에요. ${g.name}은 ${BATHS[g.bath].name}으로 가셔야 해요!`);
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
    this.mood(g, dt);
    // 몸체·화면 위치
    g.body.setNextKinematicTranslation({ x: g.pos.x, y: g.pos.y + 0.85, z: g.pos.z });
    g.mesh.position.copy(g.pos);
    g.mesh.position.y += g.god.hover + Math.sin(this.elapsedMs / 420 + g.index) * 0.06; // 신령은 살짝 떠 있어요
    if (g.state === "riding") g.mesh.position.y -= 0.35;
    g.mesh.rotation.set(0, g.heading, 0);
    g.marker.position.set(g.pos.x, g.pos.y + 2.6 + Math.sin(this.elapsedMs / 300) * 0.08, g.pos.z);
  }

  // 인내심: 태운 뒤부터 줄어듦. 덜컹(갑자기 속도가 바뀜)·물에 빠짐(다시 세우기)도 깎임
  private mood(g: Guest, dt: number) {
    const R = this.play.rickshaw;
    const counting = g.state !== "waiting" && g.state !== "boarding";
    if (counting) {
      g.patience = Math.max(0, g.patience - dt);
      if (g.state === "riding") {
        this.bumpCool -= dt;
        const v = R.velocity;
        const jolt = Math.hypot(v.x - this.lastVel.x, v.z - this.lastVel.z) + Math.abs(v.y - this.lastVel.y) * 0.6;
        this.lastVel.copy(v);
        if (jolt > 3.2 && this.bumpCool <= 0) this.bump(g, 1);
      }
      if (this.play.penaltyMs > this.lastPenalty) this.bump(g, 2.5);
      if (!g.hurried && g.patience / g.god.patience < 0.3) {
        g.hurried = true;
        this.speak(g.god.lines.hurry, 3.5);
      }
    }
    this.lastPenalty = this.play.penaltyMs;
    // 말풍선 위치: 머리 위를 화면 좌표로
    this.sayTimer -= dt;
    if (this.sayTimer <= 0) this.say.style.display = "none";
    const showGauge = counting;
    const talking = this.sayTimer > 0;
    if (!showGauge && !talking) {
      this.bubble.style.display = "none";
      return;
    }
    const p = g.mesh.position.clone();
    p.y += 3.05; // 탕 표시(동그라미) 위
    p.project(this.play.camera);
    if (p.z > 1 || Math.abs(p.x) > 1.2 || Math.abs(p.y) > 1.2) {
      this.bubble.style.display = "none";
      return;
    }
    this.bubble.style.display = "";
    this.bubble.style.left = `${((p.x + 1) / 2) * innerWidth}px`;
    this.bubble.style.top = `${((1 - p.y) / 2) * innerHeight}px`;
    const ratio = g.patience / g.god.patience;
    (this.fill.parentElement as HTMLElement).style.display = showGauge ? "" : "none";
    this.fill.style.width = `${Math.round(ratio * 100)}%`;
    this.fill.dataset.level = ratio >= 0.5 ? "good" : ratio >= 0.2 ? "mid" : "low";
  }

  private bump(g: Guest, scale: number) {
    this.bumpCool = 1.2;
    g.patience = Math.max(0, g.patience - g.god.bumpCost * scale * this.play.perk.bump);
    this.speak(g.god.lines.bump, 1.8);
    this.events.onBump?.();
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
    const stars = starsFor(g.patience / g.god.patience);
    const tip = stars * g.god.tipPerStar;
    this.stars.push(stars);
    this.tips += tip;
    const pos = g.pos.clone();
    this.events.onServed?.(this.served, g.bath, stars, pos);
    this.play.hud.toast(`${g.name}: “${g.god.lines.thanks[stars - 1]}” ${"★".repeat(stars)}${"☆".repeat(3 - stars)} 팁 ${tip}냥 (${this.served}/5)`, 3.2);
    this.clear();
    if (this.served >= GODS.length) {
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

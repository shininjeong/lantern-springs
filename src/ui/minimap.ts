import type * as THREE from "three/webgpu";
import { BATHS, FERRY, HALL, LAKE_Z, ROADS, STREAM_X, WORLD_SIZE, BRIDGE } from "../world/layout";
import { isMobile } from "../lib/quality";

// 오른쪽 위 미니맵: 길·탕·나루터 + 나(화살표) + 목표(깜빡이는 원)
export class Minimap {
  canvas = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private size: number;
  private dpr = Math.min(devicePixelRatio, 2);

  constructor() {
    this.size = isMobile ? 118 : 168;
    this.canvas.className = "minimap";
    this.canvas.width = this.canvas.height = this.size * this.dpr;
    this.canvas.style.width = this.canvas.style.height = `${this.size}px`;
    document.body.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d")!;
    this.base = this.drawBase();
  }

  private toMap(x: number, z: number): [number, number] {
    const s = (this.size * this.dpr) / WORLD_SIZE;
    return [(x + WORLD_SIZE / 2) * s, (z + WORLD_SIZE / 2) * s];
  }

  private drawBase() {
    const c = document.createElement("canvas");
    c.width = c.height = this.size * this.dpr;
    const g = c.getContext("2d")!;
    const S = this.size * this.dpr;
    g.fillStyle = "rgba(18, 28, 22, 0.9)";
    g.fillRect(0, 0, S, S);
    // 호수
    const [, lz] = this.toMap(0, LAKE_Z + 1);
    g.fillStyle = "#1d4e6b";
    g.fillRect(0, lz, S, S - lz);
    // 개울
    g.strokeStyle = "#2f7fa8";
    g.lineWidth = 3 * this.dpr;
    g.beginPath();
    g.moveTo(...this.toMap(STREAM_X, -WORLD_SIZE / 2));
    g.lineTo(...this.toMap(STREAM_X, LAKE_Z));
    g.stroke();
    // 길
    g.strokeStyle = "#a08a64";
    g.lineWidth = 3.2 * this.dpr;
    g.lineCap = g.lineJoin = "round";
    for (const r of ROADS) {
      g.beginPath();
      r.forEach(([x, z], i) => (i ? g.lineTo(...this.toMap(x, z)) : g.moveTo(...this.toMap(x, z))));
      g.stroke();
    }
    g.strokeStyle = "#c0392b";
    g.lineWidth = 4 * this.dpr;
    g.beginPath();
    g.moveTo(...this.toMap(BRIDGE.from[0], BRIDGE.from[1]));
    g.lineTo(...this.toMap(BRIDGE.to[0], BRIDGE.to[1]));
    g.stroke();
    // 등불관
    const [hx, hz] = this.toMap(HALL[0], HALL[1]);
    g.fillStyle = "#6e2a1f";
    g.fillRect(hx - 6 * this.dpr, hz - 6 * this.dpr, 12 * this.dpr, 12 * this.dpr);
    // 탕
    g.font = `bold ${10 * this.dpr}px Pretendard, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const b of Object.values(BATHS)) {
      const [x, z] = this.toMap(b.center[0], b.center[1]);
      g.fillStyle = `#${b.color.toString(16).padStart(6, "0")}`;
      g.beginPath();
      g.arc(x, z, 7.5 * this.dpr, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#1a1205";
      g.fillText(b.short, x, z + 0.5 * this.dpr);
    }
    // 나루터
    const [fx, fz] = this.toMap(FERRY.pickup[0], FERRY.pickup[1]);
    g.fillStyle = "#ffc46b";
    g.fillRect(fx - 4 * this.dpr, fz - 4 * this.dpr, 8 * this.dpr, 8 * this.dpr);
    return c;
  }

  draw(me: THREE.Vector3, heading: number, target: THREE.Vector3 | null, t: number, dots: THREE.Vector3[] = []) {
    const g = this.ctx;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.base, 0, 0);
    g.fillStyle = "#ff9a3d"; // 남은 등불
    for (const d of dots) {
      const [x, z] = this.toMap(d.x, d.z);
      g.beginPath();
      g.arc(x, z, 2.4 * this.dpr, 0, Math.PI * 2);
      g.fill();
    }
    if (target) {
      const [x, z] = this.toMap(target.x, target.z);
      g.strokeStyle = `rgba(255, 196, 107, ${0.55 + 0.45 * Math.sin(t * 6)})`;
      g.lineWidth = 2.5 * this.dpr;
      g.beginPath();
      g.arc(x, z, (9 + 2 * Math.sin(t * 6)) * this.dpr, 0, Math.PI * 2);
      g.stroke();
    }
    const [px, pz] = this.toMap(me.x, me.z);
    g.save();
    g.translate(px, pz);
    g.rotate(-heading + Math.PI); // heading 0 = +z (지도 아래쪽)
    g.fillStyle = "#ffffff";
    g.strokeStyle = "#1a1205";
    g.lineWidth = 1.5 * this.dpr;
    g.beginPath();
    g.moveTo(0, -7 * this.dpr);
    g.lineTo(5 * this.dpr, 6 * this.dpr);
    g.lineTo(0, 3 * this.dpr);
    g.lineTo(-5 * this.dpr, 6 * this.dpr);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
}

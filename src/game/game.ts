import * as THREE from "three/webgpu";
import { pass } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { createRenderer, type Backend } from "../core/renderer";
import { Hud } from "../ui/hud";
import {
  QUALITY_PRESETS,
  TARGET_FPS,
  initialQuality,
  lowerQuality,
  nextQuality,
  saveQuality,
  type Quality,
} from "../lib/quality";

// 게임 전체를 묶는 뼈대: 렌더러·장면·카메라·루프·품질
export class Game {
  renderer!: THREE.WebGPURenderer;
  backend!: Backend;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 400);
  hud!: Hud;
  quality: Quality = initialQuality();
  private updaters: ((dt: number, t: number) => void)[] = [];
  private qualityListeners: ((q: Quality) => void)[] = [];
  private pipeline: THREE.RenderPipeline | null = null;
  private time = 0;
  private last = 0;
  private lowFpsTime = 0;
  private autoCooldown = 6;

  async init(container: HTMLElement) {
    const { renderer, backend } = await createRenderer(this.quality !== "low");
    this.renderer = renderer;
    this.backend = backend;
    renderer.setSize(innerWidth, innerHeight);
    container.appendChild(renderer.domElement);
    this.hud = new Hud(backend, this.quality);
    this.applyQuality(this.quality, false);

    this.scene.background = new THREE.Color(0x0b1430);
    this.scene.fog = new THREE.Fog(0x111b36, 55, 230);

    addEventListener("resize", () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
    addEventListener("keydown", (e) => {
      if (e.code === "KeyQ" && !isTyping(e)) this.setQuality(nextQuality(this.quality));
    });
  }

  onUpdate(fn: (dt: number, t: number) => void) {
    this.updaters.push(fn);
  }

  onQuality(fn: (q: Quality) => void) {
    this.qualityListeners.push(fn);
    fn(this.quality);
  }

  setQuality(q: Quality, announce = true) {
    this.applyQuality(q, announce);
    saveQuality(q);
  }

  private applyQuality(q: Quality, announce: boolean) {
    this.quality = q;
    const p = QUALITY_PRESETS[q];
    this.renderer.setPixelRatio(p.pixelRatio);
    this.renderer.shadowMap.enabled = p.shadows;
    this.hud.setQuality(q);
    for (const fn of this.qualityListeners) fn(q);
    if (announce) this.hud.toast(`품질: ${q}`);
  }

  // 한 프레임 그리기. high 품질은 등불 번짐(블룸) 효과.
  renderFrame() {
    if (QUALITY_PRESETS[this.quality].bloom) {
      if (!this.pipeline) {
        this.pipeline = new THREE.RenderPipeline(this.renderer);
        const scenePass = pass(this.scene, this.camera);
        const color = scenePass.getTextureNode("output");
        this.pipeline.outputNode = color.add(bloom(color, 0.55, 0.35, 0.82));
      }
      this.pipeline.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  // 자동 확인용: 작은 화면에 그려서 픽셀을 읽음 (WebGPU 도 확인 가능)
  async snapshot(w = 160, h = 90) {
    const rt = new THREE.RenderTarget(w, h);
    const aspect = this.camera.aspect;
    this.renderer.setRenderTarget(rt);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.camera.aspect = aspect;
    const px = (await this.renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h)) as Uint8Array;
    rt.dispose();
    let sum = 0, bright = 0;
    for (let i = 0; i < px.length; i += 4) {
      const l = (px[i] + px[i + 1] + px[i + 2]) / 3;
      sum += l;
      if (l > 140) bright++;
    }
    return { avg: Math.round(sum / (px.length / 4)), brightPct: +((100 * bright) / (px.length / 4)).toFixed(2) };
  }

  // 목표 프레임에 맞춰 그리기. 실제 FPS 가 계속 낮으면 품질을 한 단계 내림.
  start(render: () => void) {
    const minFrame = 1000 / TARGET_FPS - 1.5;
    this.renderer.setAnimationLoop((now: number) => {
      if (this.last && now - this.last < minFrame) return;
      const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 1 / TARGET_FPS;
      this.last = now;
      this.time += dt;
      for (const fn of this.updaters) fn(dt, this.time);
      render();
      this.hud.tick(dt);
      this.autoAdjust(dt);
    });
  }

  private autoAdjust(dt: number) {
    this.autoCooldown -= dt;
    if (this.autoCooldown > 0 || this.hud.fps === 0) return;
    if (this.hud.fps < TARGET_FPS * 0.75) this.lowFpsTime += dt;
    else this.lowFpsTime = Math.max(0, this.lowFpsTime - dt);
    if (this.lowFpsTime > 4) {
      const lower = lowerQuality(this.quality);
      this.lowFpsTime = 0;
      this.autoCooldown = 8;
      if (lower) {
        this.setQuality(lower, false);
        this.hud.toast(`화면이 느려서 품질을 ${lower}(으)로 낮췄어요`);
      }
    }
  }
}

export const isTyping = (e: Event) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
};

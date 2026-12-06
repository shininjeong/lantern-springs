import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./style.css";
import * as THREE from "three/webgpu";
import { Game } from "./game/game";
import { Physics } from "./core/physics";
import { loadTemplates } from "./world/assets";
import { VillageWorld } from "./world/world";
import { NightSky } from "./world/sky";
import { groundHeight } from "./world/layout";

async function boot() {
  const loading = document.createElement("div");
  loading.className = "loading";
  loading.innerHTML = `<div class="loading-title">등불 온천 마을</div><div class="loading-bar"><i></i></div>`;
  document.body.appendChild(loading);
  const bar = loading.querySelector("i")!;

  const game = new Game();
  await game.init(document.querySelector<HTMLElement>("#app")!);
  const [physics, tpl] = await Promise.all([Physics.create(), loadTemplates((r) => (bar.style.width = `${Math.round(r * 100)}%`))]);

  const world = new VillageWorld(physics, tpl).build();
  const sky = new NightSky(world.lanternLights);
  game.scene.add(world.root, sky.root);
  game.onQuality((q) => {
    world.setQuality(q);
    sky.setQuality(q);
  });

  // 임시 카메라: 마을을 천천히 돌아봄 (3단계에서 주인공 카메라로 교체)
  const focus = new THREE.Vector3();
  game.onUpdate((dt, t) => {
    physics.update(dt);
    world.update(t);
    const a = t * 0.05;
    game.camera.position.set(Math.cos(a) * 70, 38, Math.sin(a) * 70 + 20);
    focus.set(0, 6, 10);
    game.camera.lookAt(focus);
    sky.update(dt, focus);
  });

  loading.classList.add("done");
  setTimeout(() => loading.remove(), 600);
  game.start(() => game.renderFrame());
  exposeForTests({ game, physics, world, groundHeight });
}

// ?test=1 일 때만 자동 확인용 정보를 열어 둠 (서버 검사에는 영향 없음)
function exposeForTests(refs: Record<string, unknown>) {
  if (new URLSearchParams(location.search).get("test") !== "1") return;
  const w = window as unknown as { __game: unknown; __refs: unknown };
  w.__game = refs.game;
  w.__refs = refs;
}

boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML("beforeend", `<div class="fatal">화면을 시작하지 못했어요: ${String(err?.message ?? err)}</div>`);
});

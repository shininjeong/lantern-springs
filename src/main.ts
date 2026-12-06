import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./style.css";
import { Game } from "./game/game";
import { Physics } from "./core/physics";
import { loadTemplates } from "./world/assets";
import { VillageWorld } from "./world/world";
import { NightSky } from "./world/sky";
import { groundHeight } from "./world/layout";
import { Play } from "./game/play";
import { Run } from "./game/run";
import { Sfx } from "./audio/sfx";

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

  const play = new Play(game, physics, tpl, world, sky);
  const sfx = new Sfx();
  const run = new Run(physics, tpl, world, play, sfx);
  addEventListener("keydown", (e) => {
    if (e.code === "KeyM" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
      game.hud.toast(sfx.toggleMute() ? "소리 끔 (M)" : "소리 켬 (M)");
    }
  });
  if (new URLSearchParams(location.search).get("autostart") === "1") run.start();

  loading.classList.add("done");
  setTimeout(() => loading.remove(), 600);
  game.start(() => game.renderFrame());
  exposeForTests({ game, physics, world, groundHeight, play, run, sfx });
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

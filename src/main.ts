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
import { Screens } from "./ui/screens";
import { garage } from "./game/garage";
import { api } from "./api/client";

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
  let runId: string | null = null;
  let playerName = "";
  const startRun = async (name: string) => {
    playerName = name;
    runId = null;
    run.start();
    play.input.enabled = true;
    sfx.fanfare(false);
    try {
      runId = (await api.startRun(game.backend, game.quality)).runId;
    } catch (e) {
      game.hud.toast(`기록 저장 없이 진행해요: ${(e as Error).message}`, 4);
    }
  };
  const screens = new Screens({ onStart: (name) => void startRun(name), onSkin: (sk) => run.setSkin(sk) });
  const run = new Run(physics, tpl, world, play, sfx, {
    onFinished: (res) => {
      play.input.enabled = false;
      const save = runId ? api.finishRun(runId, playerName, res.totalMs, res.lanterns, res.stars) : null;
      runId = null;
      game.hud.toast("🎆 신령 다섯 분 모두 안내 완료! 🎆", 3.4);
      const fresh = garage.award(res);
      if (fresh.length) setTimeout(() => run.setSkin(garage.selected), 3800);
      // 불꽃놀이를 잠깐 보여 준 뒤 결과 화면
      setTimeout(() => void screens.result(playerName, res, fresh, save, () => void startRun(playerName)), 3800);
    },
  });
  play.input.enabled = false;
  screens.title();
  addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === "KeyM") game.hud.toast(sfx.toggleMute() ? "소리 끔 (M)" : "소리 켬 (M)");
    if (e.code === "Escape" && play.running) {
      run.stop();
      play.input.enabled = false;
      runId = null;
      screens.title("이번 판은 그만했어요.");
    }
  });
  if (new URLSearchParams(location.search).get("autostart") === "1") {
    screens.hide();
    void startRun("테스트");
  }

  loading.classList.add("done");
  setTimeout(() => loading.remove(), 600);
  game.start(() => game.renderFrame());
  exposeForTests({ game, physics, world, groundHeight, play, run, sfx, screens });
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

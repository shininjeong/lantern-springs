import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./style.css";
import * as THREE from "three/webgpu";
import { Game } from "./game/game";

async function boot() {
  const game = new Game();
  await game.init(document.querySelector<HTMLElement>("#app")!);

  // 임시 장면 (2단계에서 마을로 교체)
  const { scene, camera } = game;
  scene.add(new THREE.HemisphereLight(0x3a4a7a, 0x1a1410, 1.2));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x2f4a2a }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff9a2e, emissiveIntensity: 3 }),
  );
  lantern.position.set(0, 2, 0);
  scene.add(lantern);
  camera.position.set(6, 4, 8);
  camera.lookAt(0, 1.5, 0);
  game.onUpdate((_, t) => (lantern.position.y = 2 + Math.sin(t * 2) * 0.2));

  game.start(() => game.renderer.render(scene, camera));
  exposeForTests(game);
}

// ?test=1 일 때만 자동 확인용 정보를 열어 둠 (서버 검사에는 영향 없음)
function exposeForTests(game: Game) {
  if (new URLSearchParams(location.search).get("test") !== "1") return;
  (window as unknown as { __game: Game }).__game = game;
}

boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML("beforeend", `<div class="fatal">화면을 시작하지 못했어요: ${String(err?.message ?? err)}</div>`);
});

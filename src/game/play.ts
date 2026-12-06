import * as THREE from "three/webgpu";
import type { Game } from "./game";
import type { Physics } from "../core/physics";
import { Input } from "../core/input";
import { FollowCamera } from "../core/camera";
import { Player } from "../player/player";
import type { Templates } from "../world/assets";
import type { VillageWorld } from "../world/world";
import type { NightSky } from "../world/sky";
import { FERRY, groundHeight } from "../world/layout";

// 플레이 중인 모든 것(주인공·카메라·탈것·손님)을 매 프레임 움직임
export class Play {
  input: Input;
  cam: FollowCamera;
  player: Player;
  focus = new THREE.Vector3();
  private game: Game;
  private physics: Physics;
  private world: VillageWorld;
  private sky: NightSky;

  constructor(game: Game, physics: Physics, tpl: Templates, world: VillageWorld, sky: NightSky) {
    this.game = game;
    this.physics = physics;
    this.world = world;
    this.sky = sky;
    this.input = new Input(game.renderer.domElement);
    this.cam = new FollowCamera(game.camera, groundHeight);
    const start = new THREE.Vector3(FERRY.start[0] - 2.5, 0, FERRY.start[1] + 1.5);
    start.y = groundHeight(start.x, start.z);
    this.player = new Player(physics, tpl.porter, start);
    game.scene.add(this.player.mesh);

    physics.onBeforeStep((dt) => this.fixedStep(dt));
    game.onUpdate((dt, t) => this.update(dt, t));
  }

  private fixedStep(dt: number) {
    this.player.step(dt, this.input, this.cam);
  }

  private update(dt: number, t: number) {
    this.input.update();
    this.physics.update(dt);
    this.player.syncMesh(dt);
    this.focus.copy(this.player.feet);
    this.cam.update(dt, this.focus, this.input);
    this.world.update(t);
    this.sky.update(dt, this.focus);
    this.game.hud.setHint(this.input.touchUI ? "" : "WASD 이동 · Shift 달리기 · 마우스 드래그로 둘러보기 · Q 품질");
    this.input.endFrame();
  }
}

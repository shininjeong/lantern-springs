import RAPIER from "@dimforge/rapier3d-compat";

export { RAPIER };
export type World = RAPIER.World;

export const FIXED_DT = 1 / 60;

// 물리는 고정 간격(1/60초)으로 진행. 화면이 30fps 면 한 프레임에 두 번.
export class Physics {
  world: RAPIER.World;
  private acc = 0;
  private beforeStep: ((dt: number) => void)[] = [];
  private afterStep: ((dt: number) => void)[] = [];

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_DT;
  }

  static async create() {
    await RAPIER.init();
    return new Physics();
  }

  onBeforeStep(fn: (dt: number) => void) {
    this.beforeStep.push(fn);
  }
  onAfterStep(fn: (dt: number) => void) {
    this.afterStep.push(fn);
  }

  update(dt: number) {
    this.acc = Math.min(this.acc + dt, FIXED_DT * 4);
    while (this.acc >= FIXED_DT) {
      for (const fn of this.beforeStep) fn(FIXED_DT);
      this.world.step();
      for (const fn of this.afterStep) fn(FIXED_DT);
      this.acc -= FIXED_DT;
    }
  }

  // 아래로 광선을 쏴서 바닥 높이 찾기
  groundAt(x: number, z: number, fromY = 60, excludeBody?: RAPIER.RigidBody) {
    const ray = new RAPIER.Ray({ x, y: fromY, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, 200, true, undefined, undefined, undefined, excludeBody, (c) => !c.isSensor());
    return hit ? fromY - hit.timeOfImpact : null;
  }
}

import * as THREE from "three/webgpu";
import type { Input } from "./input";

// 3인칭 카메라: 대상 뒤에서 따라감. 마우스·터치 드래그로 돌림.
export class FollowCamera {
  yaw = 0; // 0 = 대상의 +z 쪽(남쪽) 뒤에서 북쪽을 바라봄
  pitch = 0.32;
  distance = 6.5;
  height = 1.6;
  private target = new THREE.Vector3();
  private initialized = false;
  private camera: THREE.PerspectiveCamera;
  private groundAt: (x: number, z: number) => number;

  constructor(camera: THREE.PerspectiveCamera, groundAt: (x: number, z: number) => number) {
    this.camera = camera;
    this.groundAt = groundAt;
  }

  // 앞 방향(땅 위): 카메라가 보는 쪽
  forward(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  // 대상이 향한 방향 뒤로 천천히 돌아감 (운전할 때)
  followHeading(headingYaw: number, dt: number, strength = 1.6) {
    let d = headingYaw - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * strength);
  }

  update(dt: number, focus: THREE.Vector3, input: Input) {
    this.yaw -= input.lookDX * 0.005;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.lookDY * 0.004, -0.15, 1.2);
    if (!this.initialized) {
      this.target.copy(focus);
      this.initialized = true;
    }
    this.target.lerp(focus, 1 - Math.exp(-dt * 10));
    const t = this.target;
    const cp = Math.cos(this.pitch);
    const pos = new THREE.Vector3(
      t.x + Math.sin(this.yaw) * cp * this.distance,
      t.y + this.height + Math.sin(this.pitch) * this.distance,
      t.z + Math.cos(this.yaw) * cp * this.distance,
    );
    const floor = this.groundAt(pos.x, pos.z) + 0.8;
    if (pos.y < floor) pos.y = floor;
    this.camera.position.copy(pos);
    this.camera.lookAt(t.x, t.y + this.height * 0.7, t.z);
  }
}

import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./style.css";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { QUALITY_PRESETS, TARGET_FPS, defaultQuality, type Quality } from "./lib/quality";

// 3D 에셋을 불러올 때는 항상 mediaUrl() 을 쓰세요. 예: loader.load(mediaUrl("models/world.glb"))

async function start() {
  await RAPIER.init();

  let quality: Quality = defaultQuality();
  const preset = () => QUALITY_PRESETS[quality];

  const renderer = new THREE.WebGLRenderer({ antialias: quality !== "low" });
  renderer.setPixelRatio(preset().pixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = preset().shadows;
  document.querySelector("#app")!.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd3ff);
  scene.fog = new THREE.Fog(0x9fd3ff, 40, 160);

  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 500);
  camera.position.set(8, 6, 12);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(20, 30, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(preset().shadowMapSize);
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({ color: 0x6aa84f }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // 물리 월드 (움직임 같은 순간 상태는 메모리에만 — DB에 쓰지 않음)
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.1, 100).setTranslation(0, -0.1, 0));

  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xff8844 }));
  box.castShadow = true;
  scene.add(box);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 8, 0).setAngvel({ x: 1, y: 2, z: 0 }));
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setRestitution(0.4), body);

  const hud = document.createElement("div");
  hud.className = "hud";
  document.body.appendChild(hud);
  const updateHud = () => (hud.textContent = `품질: ${quality} · 목표 ${TARGET_FPS}fps (Q 키로 변경)`);
  updateHud();

  addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() !== "q") return;
    quality = quality === "low" ? "medium" : quality === "medium" ? "high" : "low";
    renderer.setPixelRatio(preset().pixelRatio);
    renderer.shadowMap.enabled = preset().shadows;
    sun.shadow.mapSize.setScalar(preset().shadowMapSize);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    updateHud();
  });

  addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  const frameInterval = 1000 / TARGET_FPS;
  let last = 0;
  renderer.setAnimationLoop((now) => {
    if (now - last < frameInterval - 1) return;
    last = now;
    world.step();
    const p = body.translation();
    const r = body.rotation();
    box.position.set(p.x, p.y, p.z);
    box.quaternion.set(r.x, r.y, r.z, r.w);
    renderer.render(scene, camera);
  });
}

start();

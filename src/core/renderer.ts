import * as THREE from "three/webgpu";

export type Backend = "webgpu" | "webgl";

// 기본은 WebGPU. 못 쓰면 three 가 WebGL2 백엔드로 자동 전환.
// 주소 끝에 ?renderer=webgl 을 붙이면 WebGL2 강제.
export async function createRenderer(antialias: boolean) {
  const forceWebGL = new URLSearchParams(location.search).get("renderer") === "webgl";
  const renderer = new THREE.WebGPURenderer({ antialias, forceWebGL, powerPreference: "high-performance" });
  await renderer.init();
  const backend: Backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl";
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  return { renderer, backend, forced: forceWebGL };
}

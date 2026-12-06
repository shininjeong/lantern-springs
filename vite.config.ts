import { defineConfig } from "vite";

export default defineConfig({
  build: {
    outDir: "dist",
    assetsDir: "assets",
    // 빌드 파일은 모두 해시 이름 → public/_headers 에서 1년 immutable 캐시
    rolldownOptions: {
      output: {
        entryFileNames: "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
    // rapier-compat 은 wasm 을 JS 안에 담아 커요. 첫 화면 예산(10MB) 안이면 괜찮아요.
    chunkSizeWarningLimit: 6000,
  },
});

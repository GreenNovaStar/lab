import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative base so the build works on GitHub Pages under any repo name (routing is hash-based).
  base: "./",
  test: {
    environment: "jsdom",
  },
});

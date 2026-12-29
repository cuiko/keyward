import path from "node:path"
import { defineConfig } from "vitest/config"

export default defineConfig({
  define: { __KEYWARD_DEBUG__: process.env.KEYWARD_DEBUG === "1" },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  test: {
    include: ["e2e/**/*.e2e.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    fileParallelism: false,
  },
})

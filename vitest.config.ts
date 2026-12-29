import { defineConfig } from "vitest/config"
import { WxtVitest } from "wxt/testing/vitest-plugin"

export default defineConfig({
  define: { __KEYWARD_DEBUG__: process.env.KEYWARD_DEBUG === "1" },
  // WXT resolves a dev URL for its test plugins, but Vitest never starts that server.
  plugins: [WxtVitest({ dev: { server: { port: 3000, strictPort: true } } })],
  test: {
    exclude: ["node_modules/**", ".output/**", "e2e/**"],
    setupFiles: ["./vitest.setup.ts"],
  },
})

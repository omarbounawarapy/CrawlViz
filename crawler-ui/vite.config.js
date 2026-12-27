import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    setupFiles: ["./src/test/setup.ts"],
    environment: "jsdom",
    // Stylesheets are empty in tests, except the one global.test.ts reads.
    css: { include: [/src\/global\.css/] },
    globals: true,
    testTimeout: 30000,
  },
});

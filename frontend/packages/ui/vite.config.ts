/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Only for the package's component tests; the dashboard builds the code.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    restoreMocks: true,
    // tokens.test.ts reads the stylesheet; vitest empties CSS otherwise.
    css: { include: [/styles\.css/] },
  },
});

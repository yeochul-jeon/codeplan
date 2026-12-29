import { defineConfig } from "vitest/config";
import { forVite } from "./scripts/map-text.mjs";

export default defineConfig({
  plugins: [forVite],
  test: {
    maxWorkers: 4,
    testTimeout: 30000,
  },
});

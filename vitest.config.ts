import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests met een echte browser hebben meer tijd nodig dan de standaard 5 seconden.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});

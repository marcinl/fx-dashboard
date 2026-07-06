import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    environmentMatchGlobs: [["client/**", "jsdom"]],
    include: ["server/tests/**/*.test.ts", "client/tests/**/*.test.{ts,tsx}"],
  },
});

import { defineConfig } from "vitest/config";

export default defineConfig({ test: { environment: "jsdom", css: true, include: ["tests/*.test.ts"] } });

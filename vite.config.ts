import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: { ignorePatterns: ["worker-configuration.d.ts", "pnpm-lock.yaml"] },
  lint: {
    ignorePatterns: ["worker-configuration.d.ts"],
    plugins: ["typescript", "oxc"],
  },
});

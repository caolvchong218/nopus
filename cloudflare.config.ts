import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: process.env.NOPUS_LEGACY === "1" ? "refuse-ai" : "nopus",
    compatibilityDate: "2026-09-01",
    entrypoint: "./src/index.js",
    workersDev: true,
    assets: {},
    observability: { enabled: false },
    env: {
      LIMITER: bindings.rateLimit({
        namespace: "21812023",
        simple: { limit: 20, period: 60 },
      }),
    },
  },
});

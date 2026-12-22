import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig } from "vite";

const api: Plugin = {
  name: "slop-api",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      // @ts-expect-error plain JavaScript module shared with the production server
      const { handleApi } = await import("./server/api.mjs");
      if (!(await handleApi(req, res))) next();
    });
  },
};

export default defineConfig({ plugins: [react(), tailwindcss(), api] });

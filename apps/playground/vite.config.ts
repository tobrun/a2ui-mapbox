import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

const root = fileURLToPath(new URL("../..", import.meta.url));
const source = (path: string) => fileURLToPath(new URL(`../../packages/${path}`, import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, "");
  return {
    plugins: [react()],
    // The playground runs the packages from source, so a change shows without a rebuild.
    resolve: {
      alias: {
        "@mapbox/a2ui-react/styles.css": source("react/src/styles.css"),
        "@mapbox/a2ui-react": source("react/src/index.ts"),
        "@mapbox/a2ui-catalog": source("catalog/src/index.ts"),
      },
    },
    define: {
      __MAPBOX_ACCESS_TOKEN__: JSON.stringify(
        process.env.MAPBOX_ACCESS_TOKEN ?? env.MAPBOX_ACCESS_TOKEN ?? "",
      ),
    },
    server: { port: Number(process.env.PLAYGROUND_PORT ?? 5180), strictPort: true },
  };
});

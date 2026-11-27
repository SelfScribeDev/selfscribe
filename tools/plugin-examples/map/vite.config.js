// One ES module with everything inside (Leaflet and its CSS too): the Selfscribe app loads a
// plugin as a single file.
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    lib: { entry: "src/index.js", formats: ["es"], fileName: () => "map.js" },
    minify: false,
  },
  test: { environment: "happy-dom" },
});

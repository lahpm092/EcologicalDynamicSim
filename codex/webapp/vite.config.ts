import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Desktop web simulator. Fixtures are served from public/fixtures (synced from ../../contract).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, open: false },
});

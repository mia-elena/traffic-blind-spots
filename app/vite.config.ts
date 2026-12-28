import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Embed the checked summaries, styles and runtime for an offline presentation.
export default defineConfig({
  base: "./",
  plugins: [react(), viteSingleFile()],
});

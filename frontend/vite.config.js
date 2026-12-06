import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The website calls the API on its own origin (/api, /health). In development and
// `npm run preview` Vite forwards those paths to the ASP.NET Core API.
// Set WBC_API_PROXY to point somewhere other than http://localhost:5214.
const apiTarget = process.env.WBC_API_PROXY || "http://localhost:5214";

const proxy = {
  "/api": { target: apiTarget, changeOrigin: true },
  "/health": { target: apiTarget, changeOrigin: true },
};

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{js,jsx}"],
  },
});

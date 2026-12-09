import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");

  return ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    VitePWA({
      // Updates install in the background and apply on the next safe moment (see src/lib/app-update.ts).
      registerType: "prompt",
      injectRegister: false,
      workbox: {
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // Precache the app shell and code only; media is cached on demand for slow mobile data.
        // Lean install: preload only the shell and initial entry dependencies.
        globPatterns: ["**/*.{css,html,ico,webmanifest}", "assets/index-*.js", "assets/vendor-react-*.js", "assets/vendor-ui-*.js", "assets/vendor-query-*.js"],
        maximumFileSizeToCacheInBytes: 1024 * 1024,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [new RegExp("^/(zh-Hant|ceb|ckb|haw|hil|ilo|af|am|ar|as|az|be|bg|bn|bs|ca|cs|cy|da|de|dv|el|eo|es|et|eu|fa|fi|fr|fy|ga|gd|gl|gu|ha|he|hi|hr|ht|hu|hy|id|ig|is|it|ja|jv|ka|kk|km|kn|ko|ku|ky|lb|lo|lt|lv|mg|mi|mk|ml|mn|mr|ms|mt|my|nb|ne|nl|ny|om|or|pa|pl|ps|pt|qu|ro|ru|rw|sd|si|sk|sl|sm|sn|so|sq|sr|st|su|sv|sw|ta|te|tg|th|ti|tk|tl|tr|tt|ug|uk|ur|uz|vi|xh|yi|yo|zh|zu|en)/?$"), /^\/sitemap\.xml$/, /^\/robots\.txt$/, /^\/~oauth/, /^\/api/, /^\/functions/],
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com/,
            handler: "StaleWhileRevalidate",
            options: { cacheName: "google-fonts-stylesheets" },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com/,
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts-webfonts",
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            urlPattern: ({ request, url }) => request.destination === "script" && url.pathname.startsWith("/assets/"),
            handler: "CacheFirst",
            options: { cacheName: "babycam-route-chunks", expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
          {
            urlPattern: /\.(?:png|jpe?g|webp|avif|gif)$/i,
            handler: "CacheFirst",
            options: {
              cacheName: "babycam-images",
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      manifest: {
        id: "/",
        name: "BabyCam.io — Baby Monitor",
        short_name: "BabyCam",
        description: "Turn any phone into a private live baby monitor. Watch from anywhere in the world.",
        theme_color: "#0a1628",
        background_color: "#0a1628",
        display: "standalone",
        display_override: ["standalone", "minimal-ui"],
        // A camera phone often sits sideways on a shelf: allow both orientations.
        orientation: "any",
        start_url: "/?source=pwa",
        scope: "/",
        categories: ["lifestyle", "utilities", "parenting"],
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        screenshots: [
          { src: "/screenshots/hero.png", sizes: "576x1024", type: "image/png", form_factor: "narrow", label: "Turn any phone into a baby monitor" },
          { src: "/screenshots/features.png", sizes: "576x1024", type: "image/png", form_factor: "narrow", label: "Live video, two-way audio and cry alerts" },
          { src: "/screenshots/dashboard.png", sizes: "576x1024", type: "image/png", form_factor: "narrow", label: "All your cameras in one place" },
          { src: "/screenshots/pricing.png", sizes: "576x1024", type: "image/png", form_factor: "narrow", label: "Free, or Pro with Ultra HD" },
        ],
        shortcuts: [
          { name: "My cameras", short_name: "Cameras", url: "/dashboard?source=shortcut", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
          { name: "Recordings", short_name: "Recordings", url: "/recordings?source=shortcut", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
        ],
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    target: "es2020",
    chunkSizeWarningLimit: 300,
    cssMinify: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react/") || id.includes("node_modules/react-dom/") || id.includes("node_modules/react-router")) return "vendor-react";
          if (id.includes("node_modules/@radix-ui/")) return "vendor-ui";
          // Keep Recharts with its lazy analytics route. A shared vendor chunk
          // made Vite preload the charting library on the public landing page.
          if (id.includes("node_modules/@tanstack/react-query/")) return "vendor-query";
        },
      },
    },
    sourcemap: mode === "development",
  },

  });
});

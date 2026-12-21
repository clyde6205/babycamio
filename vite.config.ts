import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  // Public browser config for the production BabyCam backend (the owner's own Supabase
  // project "babycamio"; moved off Lovable Cloud in Dec 2026). These two values are designed to be public
  // (access is enforced by Supabase RLS), and keeping them as a last-resort fallback
  // guarantees a hosted build (Lovable, Vercel, Android) can never again ship the
  // "BabyCam.io is not configured" screen to real users.
  const DEFAULT_SUPABASE_URL = "https://vuomcmimoufowgwgmsbb.supabase.co";
  const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ1b21jbWltb3Vmb3dnd2dtc2JiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1MTQ4NDUsImV4cCI6MjExMTA5MDg0NX0._-sQ_80u6Wtw3BWR5tUA1Op6qqKFwlDqVwcA7-d64RA";

  const explicitUrl = env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const explicitKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "";
  // URL and key must come from the same project: only use a configured pair together.
  const useConfigured = Boolean(explicitUrl && explicitKey);
  const supabaseUrl = useConfigured ? explicitUrl : DEFAULT_SUPABASE_URL;
  const supabasePublishableKey = useConfigured ? explicitKey : DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  // The project id is always derived from the URL so the two can never disagree.
  let supabaseProjectId = "";
  try {
    const host = new URL(supabaseUrl).hostname;
    supabaseProjectId = host.endsWith(".supabase.co") ? host.split(".")[0] : "";
  } catch {
    supabaseProjectId = "";
  }
  if (!supabaseProjectId) supabaseProjectId = env.VITE_SUPABASE_PROJECT_ID || process.env.SUPABASE_PROJECT_ID || "";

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
        navigateFallbackDenylist: [new RegExp("^/(zh-Hant|ceb|ckb|haw|hil|ilo|af|am|ar|as|az|be|bg|bn|bs|ca|cs|cy|da|de|dv|el|eo|es|et|eu|fa|fi|fr|fy|ga|gd|gl|gu|ha|he|hi|hr|ht|hu|hy|id|ig|is|it|ja|jv|ka|kk|km|kn|ko|ku|ky|lb|lo|lt|lv|mg|mi|mk|ml|mn|mr|ms|mt|my|nb|ne|nl|ny|om|or|pa|pl|ps|pt|qu|ro|ru|rw|sd|si|sk|sl|sm|sn|so|sq|sr|st|su|sv|sw|ta|te|tg|th|ti|tk|tl|tr|tt|ug|uk|ur|uz|vi|xh|yi|yo|zh|zu|en)/?$"), /^\/sitemap\.xml$/, /^\/robots\.txt$/, /^\/~oauth/, /^\/api/, /^\/functions/, /^https:\/\/.*\.supabase\.co/],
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
  define: {
    "import.meta.env.VITE_SUPABASE_PROJECT_ID": JSON.stringify(supabaseProjectId),
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(supabaseUrl),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(supabasePublishableKey),
  },
  });
});

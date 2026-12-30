import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_WASHORA_");
  const target = env.VITE_WASHORA_TICKET_API_URL || "https://washora-user.vercel.app";
  return {
    plugins: [react()],
    server: {
      proxy: {
        "/api/admin/": {
          target,
          changeOrigin: true,
          configure(proxy) {
            proxy.on("proxyReq", (request) => request.removeHeader("origin"));
          },
        },
      },
    },
  };
});

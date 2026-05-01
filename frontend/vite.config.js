import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// During local dev we proxy /api -> the FastAPI server so the React app can
// use a relative URL (/api/...) and avoid CORS headaches. In production the
// frontend should be served behind the same domain or VITE_API_BASE_URL
// should point at the deployed API (e.g. the Render URL).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_API_PROXY_TARGET || 'https://inventory-management-system-130k.onrender.com';

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
  };
});

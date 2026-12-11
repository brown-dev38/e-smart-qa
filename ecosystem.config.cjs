/**
 * pm2 process for e-SMART QA in production.
 *
 *   npm ci && npm run build
 *   pm2 start ecosystem.config.cjs
 *   pm2 save
 *
 * Listens on 127.0.0.1:3103 only: IIS (deploy/iis/web.config) is the sole public entry point.
 * Secrets (DATABASE_URL, NEXTAUTH_SECRET, ...) belong in .env.production next to this file,
 * which Next.js loads by itself; see .env.production.example.
 */
const path = require("node:path");

const DATA_ROOT = "C:\\data\\e-smart-qa";

module.exports = {
  apps: [
    {
      name: "e-smart-qa",
      cwd: __dirname,
      // Run Next's own CLI with node directly: on Windows, pm2 cannot start the npm/next .cmd shims.
      script: path.join(__dirname, "node_modules", "next", "dist", "bin", "next"),
      args: "start --port 3103 --hostname 127.0.0.1",
      interpreter: "node",
      // One process: the login rate limiter and the document-name lock are per process.
      exec_mode: "fork",
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      min_uptime: "20s",
      restart_delay: 3000,
      max_memory_restart: "1500M",
      kill_timeout: 10000,
      time: true,
      out_file: path.join(DATA_ROOT, "logs", "out.log"),
      error_file: path.join(DATA_ROOT, "logs", "error.log"),
      merge_logs: true,
      env: {
        NODE_ENV: "production",
        PORT: "3103",
        // Uploaded files live outside the code; see lib/storage.ts.
        STORAGE_ROOT: path.join(DATA_ROOT, "storage"),
        TZ: "Asia/Bangkok",
      },
    },
  ],
};

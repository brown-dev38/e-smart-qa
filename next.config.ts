import type { NextConfig } from "next";

// Leave room for multipart fields around the application's 20 MiB file limit.
// Proxy must buffer the same complete body that Server Actions accept.
const uploadRequestLimit = "25mb";

// Sent on every response. HSTS is set by IIS, which terminates HTTPS (see deploy/iis/web.config).
// The CSP limits framing, plugins, <base> and form targets; it leaves scripts and styles alone
// because Next.js and antd inject inline ones.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
];

const nextConfig: NextConfig = {
  allowedDevOrigins: [],
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  experimental: {
    agentFeedback: true,
    proxyClientMaxBodySize: uploadRequestLimit,
    serverActions: {
      bodySizeLimit: uploadRequestLimit,
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["@prisma/client", "bcrypt", "mariadb", "pdfjs-dist", "@napi-rs/canvas", "word-extractor", "xlsx"],
  outputFileTracingIncludes: {
    "/api/quality-documents/revisions/*/preview": [
      "./node_modules/pdfjs-dist/cmaps/**/*", "./node_modules/pdfjs-dist/standard_fonts/**/*",
      "./node_modules/pdfjs-dist/wasm/**/*", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

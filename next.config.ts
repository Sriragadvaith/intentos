import type { NextConfig } from "next";
import { resolve } from "node:path";
import { publicShowcase } from "./src/lib/public-showcase";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
];

const config: NextConfig = {
  distDir: (process.env.VERCEL === "1" || process.env.INTENTOS_VERCEL_BUILD === "true")
    ? ".next"
    : publicShowcase() ? ".next-showcase" : ".next",
  turbopack: { root: resolve(".") },
  outputFileTracingRoot: resolve("."),
  serverExternalPackages: ["playwright", "playwright-core"],
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;

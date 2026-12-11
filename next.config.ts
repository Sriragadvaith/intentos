import type { NextConfig } from "next";
import { resolve } from "node:path";

const config: NextConfig = {
  turbopack: { root: resolve(".") },
  outputFileTracingRoot: resolve("."),
  serverExternalPackages: ["playwright", "playwright-core"],
  devIndicators: false,
  poweredByHeader: false,
};

export default config;

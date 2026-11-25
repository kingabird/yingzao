import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The image optimizer does not forward login cookies to protected media APIs.
  images: { unoptimized: true },
  // Keep production builds within the small VPS's memory budget.
  ...(process.env.YINGZAO_DEPLOYMENT_TARGET === "server" ? { experimental: { cpus: 1 } } : {}),
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;

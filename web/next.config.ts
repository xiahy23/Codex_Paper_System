import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["openai"],
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static site in out/: runs offline from a local server, or on any static host.
  output: "export",
  images: { unoptimized: true },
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

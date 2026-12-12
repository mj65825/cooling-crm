import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components / partial prerendering are OFF on purpose: a nonce-based
  // Content-Security-Policy needs every page rendered fresh per request, and every
  // page here is private per-user data that should never be pre-built or cached.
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

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ],
  // API routes read these at run time (lib/services/reference.ts).
  outputFileTracingIncludes: { "/api/*": ["./public/reference/titles.json", "./public/reference/roles/*.json"] },
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
};

export default nextConfig;

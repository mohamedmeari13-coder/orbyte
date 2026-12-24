import type { NextConfig } from "next";

// Staff open the admin through the storefront (https://store/admin), so the browser stays on one
// origin and the API's same-site checks hold. Run on its own (port 3080) it passes /api/v1 and
// /media through to the API the same way, for development.
const API = process.env.API_INTERNAL_URL ?? "http://localhost:4070";

const config: NextConfig = {
  basePath: "/admin",
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  transpilePackages: ["@orbyte/shared"],
  async rewrites() {
    return [
      { source: "/api/v1/:path*", destination: `${API}/api/v1/:path*`, basePath: false },
      { source: "/media/:path*", destination: `${API}/media/:path*`, basePath: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
        ],
      },
    ];
  },
};

export default config;

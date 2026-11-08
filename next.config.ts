import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  /**
   * سرو کردن نسخهٔ استاتیک سایت خیریه (v1.1.0) از public/site
   * قبل از بررسی فایل‌سیستم (beforeFiles) تا مسیر /_next/static
   * که مخصوص خود Next است هم به نسخهٔ آینه‌شده برسد.
   */
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", destination: "/site/index.html" },
        { source: "/index.html", destination: "/site/index.html" },
        { source: "/_next/static/:path*", destination: "/site/_next/static/:path*" },
        { source: "/images/:path*", destination: "/site/images/:path*" },
        { source: "/custom/:path*", destination: "/site/custom/:path*" },
        { source: "/logo.svg", destination: "/site/logo.svg" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;

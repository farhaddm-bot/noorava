import type { NextConfig } from "next";

/**
 * D-003 fix (Stage 1): The public website mirror (v1.2.0) is served from public/site
 * via beforeFiles rewrites. The previous wildcard rewrite of `/_next/static/:path*`
 * shadowed THIS app's own build assets, breaking every real app route. The mirror's
 * asset set is now frozen: an explicit list of the exact files the static site needs
 * (9 JS chunks + 1 CSS + 4 Vazirmatn fonts). Everything else under /_next/static
 * resolves to this app's own build output.
 *
 * scripts/check_mirror_assets.mjs validates that each frozen file exists in the
 * mirror; if the mirror is ever regenerated, update FROZEN_MIRROR_ASSETS accordingly.
 */
const FROZEN_MIRROR_ASSETS: string[] = [
  // JS chunks (frozen build of website v1.2.0, build 2026-11-08-r2)
  "/_next/static/chunks/turbopack-2498fc92a226689e.js",
  "/_next/static/chunks/e8d89bb938efad86.js",
  "/_next/static/chunks/0aab9f156dc0001e.js",
  "/_next/static/chunks/771dedee3f5e1621.js",
  "/_next/static/chunks/77d2792b7dba5e63.js",
  "/_next/static/chunks/664adc71bc2617c2.js",
  "/_next/static/chunks/84e4c095c32ad3b2.js",
  "/_next/static/chunks/d6be9742c084a3eb.js",
  "/_next/static/chunks/58c60a5fa6b544da.js",
  // CSS
  "/_next/static/chunks/6e9710fd76ddbc05.css",
  // Local Vazirmatn fonts
  "/_next/static/media/Vazirmatn_Regular-s.p.c2ca23de.woff2",
  "/_next/static/media/Vazirmatn_Medium-s.p.b4f84bf0.woff2",
  "/_next/static/media/Vazirmatn_Bold-s.p.af83fa93.woff2",
  "/_next/static/media/Vazirmatn_ExtraBold-s.p.5beed80d.woff2",
];

const isDev = process.env.NODE_ENV !== "production";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
  // HSTS: enforced when TLS terminates at the edge (Caddy); ignored over plain
  // HTTP in the sandbox preview. Two-year max-age with subdomains.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
  // No third-party origins (Iran-accessibility invariant, D-006).
  // S7-04: 'unsafe-eval' only in development (React refresh); production never evals.
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: { ignoreBuildErrors: true },
  reactStrictMode: false,
  async rewrites() {
    return {
      beforeFiles: [
        // Public website mirror (static, v1.2.0) — root and known asset families.
        { source: "/", destination: "/site/index.html" },
        { source: "/index.html", destination: "/site/index.html" },
        ...FROZEN_MIRROR_ASSETS.map((asset) => ({
          source: asset,
          destination: `/site${asset}`,
        })),
        { source: "/images/:path*", destination: "/site/images/:path*" },
        { source: "/custom/:path*", destination: "/site/custom/:path*" },
        { source: "/logo.svg", destination: "/site/logo.svg" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

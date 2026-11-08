import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

/**
 * D-006: Persian/RTL productization — local Vazirmatn woff2 (no Google fonts,
 * no external requests), lang=fa, dir=rtl. The public website mirror at `/`
 * is a static file and bypasses this layout entirely.
 */
const vazirmatn = localFont({
  src: [
    { path: "../assets/fonts/Vazirmatn_Regular-s.p.c2ca23de.woff2", weight: "400", style: "normal" },
    { path: "../assets/fonts/Vazirmatn_Medium-s.p.b4f84bf0.woff2", weight: "500", style: "normal" },
    { path: "../assets/fonts/Vazirmatn_Bold-s.p.af83fa93.woff2", weight: "700", style: "normal" },
    { path: "../assets/fonts/Vazirmatn_ExtraBold-s.p.5beed80d.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-vazirmatn",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "موسسه خیریه نور احسان فاطمی",
    template: "%s | خیریه نور احسان فاطمی",
  },
  description:
    "پلتفرم مدیریت و عملیات موسسه خیریه نور احسان فاطمی — پرتال عمومی و پنل سازمانی",
  icons: { icon: "/logo.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <body className={`${vazirmatn.variable} antialiased bg-background text-foreground`}>
        {children}
        <Toaster />
      </body>
    </html>
  );
}

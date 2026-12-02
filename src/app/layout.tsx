import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Sổ trọ — Ghi chợ 3 giây, chốt sổ 1 chạm",
  description:
    "Ứng dụng quản lý chi tiêu, chia tiền phòng trọ minh bạch và thanh toán nhanh bằng VietQR, MoMo.",
  applicationName: "Sổ trọ",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Sổ trọ",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#dde8f8",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-dvh text-slate-900 font-sans selection:bg-sky-100 selection:text-sky-900">
        <div aria-hidden="true" className="app-backdrop" />
        <div className="relative mx-auto min-h-dvh w-full max-w-md overflow-x-clip">
          {children}
        </div>
      </body>
    </html>
  );
}

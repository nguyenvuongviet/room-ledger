import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sổ trọ",
    short_name: "Sổ trọ",
    description: "Ghi chợ 3 giây, chốt sổ 1 chạm — Quản lý chi tiêu phòng trọ",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f7fb",
    theme_color: "#007AFF",
    orientation: "portrait",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}

import { connection, NextRequest, NextResponse } from "next/server";

const BIN_REGEX = /^\d{6}$/;
const ACCOUNT_NO_REGEX = /^[A-Za-z0-9]{1,32}$/;

function buildUpstreamUrl(
  bin: string,
  accountNo: string,
  format: "png" | "svg",
  params: URLSearchParams,
): string {
  const upstreamParams = new URLSearchParams();
  const amountRaw = params.get("amount");
  if (amountRaw && /^\d+$/.test(amountRaw) && Number(amountRaw) > 0) {
    upstreamParams.set("amount", amountRaw);
  }

  const addInfo = params.get("addInfo")?.trim();
  if (addInfo) {
    upstreamParams.set("addInfo", addInfo.slice(0, 50));
  }

  const accountName = params.get("accountName")?.trim();
  if (accountName) {
    upstreamParams.set("accountName", accountName.slice(0, 50));
  }

  const qs = upstreamParams.toString();
  const base = `https://img.vietqr.io/image/${bin}-${accountNo}-print.${format}`;
  return qs ? `${base}?${qs}` : base;
}

export async function GET(request: NextRequest) {
  await connection();

  const { searchParams } = request.nextUrl;
  const bin = (searchParams.get("bin") || "").trim();
  const accountNo = (searchParams.get("accountNo") || "").replace(/\s+/g, "");

  if (!BIN_REGEX.test(bin) || !ACCOUNT_NO_REGEX.test(accountNo)) {
    return NextResponse.json(
      { error: "Invalid bin or accountNo" },
      { status: 400 },
    );
  }

  const isDownload = searchParams.get("download") === "1";
  const rawFilename = (searchParams.get("filename") || "").trim();
  const safeBaseName = rawFilename
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .replace(/^\.+/, "");

  const pngUrl = buildUpstreamUrl(bin, accountNo, "png", searchParams);

  try {
    const pngRes = await fetch(pngUrl, {
      headers: { Accept: "image/png,image/*;q=0.8" },
      cache: "no-store",
    });
    const pngType = pngRes.headers.get("content-type") || "";

    if (pngRes.ok && pngType.includes("image/png")) {
      const buffer = await pngRes.arrayBuffer();
      const headers: Record<string, string> = {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=300",
      };
      if (isDownload) {
        const pngName = safeBaseName.endsWith(".png")
          ? safeBaseName
          : `${safeBaseName || `vietqr-${bin}-${accountNo}`}.png`;
        headers["Content-Disposition"] = `attachment; filename="${pngName}"`;
      }
      return new NextResponse(buffer, {
        status: 200,
        headers,
      });
    }

    const svgUrl = buildUpstreamUrl(bin, accountNo, "svg", searchParams);
    const svgRes = await fetch(svgUrl, {
      headers: { Accept: "image/svg+xml,image/*;q=0.8" },
      cache: "no-store",
    });

    if (svgRes.ok) {
      const svgBody = await svgRes.arrayBuffer();
      const headers: Record<string, string> = {
        "Content-Type": svgRes.headers.get("content-type") || "image/svg+xml",
        "Cache-Control": "public, max-age=300",
      };
      if (isDownload) {
        const svgName = safeBaseName.endsWith(".svg")
          ? safeBaseName
          : `${(safeBaseName || `vietqr-${bin}-${accountNo}`).replace(/\.png$/i, "")}.svg`;
        headers["Content-Disposition"] = `attachment; filename="${svgName}"`;
      }
      return new NextResponse(svgBody, {
        status: 200,
        headers,
      });
    }

    return NextResponse.json(
      { error: "Failed to fetch VietQR image" },
      { status: 502 },
    );
  } catch {
    return NextResponse.json(
      { error: "VietQR upstream unavailable" },
      { status: 502 },
    );
  }
}

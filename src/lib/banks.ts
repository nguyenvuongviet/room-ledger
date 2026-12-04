import type { BankInfo } from "@/types";
export type { BankInfo };

export const VIETNAM_BANKS: BankInfo[] = [
  {
    bin: "971025",
    code: "MOMO",
    vietqrCode: "momo",
    appId: "momo",
    appScheme: "momo://",
    name: "Ví điện tử MoMo",
    shortName: "MoMo",
    isWallet: true,
    deeplinkSupported: false,
  },
  {
    bin: "971101",
    code: "ZALOPAY",
    vietqrCode: "zalopay",
    appId: "zalopay",
    appScheme: "zalopay://",
    name: "Ví điện tử ZaloPay",
    shortName: "ZaloPay",
    logo: "https://cdn.vietqr.io/img/ZALOPAY.png",
    isWallet: true,
    deeplinkSupported: false,
  },
  {
    bin: "970422",
    code: "MB",
    vietqrCode: "mb",
    appId: "mb",
    name: "Ngân hàng TMCP Quân đội",
    shortName: "MBBank",
    logo: "https://cdn.vietqr.io/img/MB.png",
  },
  {
    bin: "970436",
    code: "VCB",
    vietqrCode: "vcb",
    appId: "vcb",
    name: "Ngân hàng TMCP Ngoại thương Việt Nam",
    shortName: "Vietcombank",
    logo: "https://cdn.vietqr.io/img/VCB.png",
  },
  {
    bin: "970418",
    code: "BIDV",
    vietqrCode: "bidv",
    appId: "bidv",
    name: "Ngân hàng TMCP Đầu tư và Phát triển Việt Nam",
    shortName: "BIDV",
    logo: "https://cdn.vietqr.io/img/BIDV.png",
  },
  {
    bin: "970407",
    code: "TCB",
    vietqrCode: "tcb",
    appId: "tcb",
    name: "Ngân hàng TMCP Kỹ thương Việt Nam",
    shortName: "Techcombank",
    logo: "https://cdn.vietqr.io/img/TCB.png",
  },
  {
    bin: "970415",
    code: "ICB",
    vietqrCode: "icb",
    appId: "icb",
    name: "Ngân hàng TMCP Công thương Việt Nam",
    shortName: "VietinBank",
    logo: "https://cdn.vietqr.io/img/ICB.png",
  },
  {
    bin: "970416",
    code: "ACB",
    vietqrCode: "acb",
    appId: "acb",
    name: "Ngân hàng TMCP Á Châu",
    shortName: "ACB",
    logo: "https://cdn.vietqr.io/img/ACB.png",
  },
  {
    bin: "970432",
    code: "VPB",
    vietqrCode: "vpb",
    appId: "vpb",
    name: "Ngân hàng TMCP Việt Nam Thịnh Vượng",
    shortName: "VPBank",
    logo: "https://cdn.vietqr.io/img/VPB.png",
  },
  {
    bin: "970423",
    code: "TPB",
    vietqrCode: "tpb",
    appId: "tpb",
    name: "Ngân hàng TMCP Tiên Phong",
    shortName: "TPBank",
    logo: "https://cdn.vietqr.io/img/TPB.png",
  },
  {
    bin: "970403",
    code: "STB",
    vietqrCode: "stb",
    appId: "stb",
    name: "Ngân hàng TMCP Sài Gòn Thương Tín",
    shortName: "Sacombank",
    logo: "https://cdn.vietqr.io/img/SACOMBANK.png",
    deeplinkSupported: false,
  },
  {
    bin: "970405",
    code: "VBA",
    vietqrCode: "vba",
    appId: "vba",
    name: "Ngân hàng Nông nghiệp và Phát triển Nông thôn",
    shortName: "Agribank",
    logo: "https://cdn.vietqr.io/img/VBA.png",
  },
  {
    bin: "970441",
    code: "VIB",
    vietqrCode: "vib",
    appId: "vib-2",
    name: "Ngân hàng TMCP Quốc tế Việt Nam",
    shortName: "VIB",
    logo: "https://cdn.vietqr.io/img/VIB.png",
  },
  {
    bin: "970437",
    code: "HDB",
    vietqrCode: "hdb",
    appId: "hdb",
    name: "Ngân hàng TMCP Phát triển TP.HCM",
    shortName: "HDBank",
    logo: "https://cdn.vietqr.io/img/HDB.png",
  },
  {
    bin: "970448",
    code: "OCB",
    vietqrCode: "ocb",
    appId: "ocb",
    name: "Ngân hàng TMCP Phương Đông",
    shortName: "OCB",
    logo: "https://cdn.vietqr.io/img/OCB.png",
  },
  {
    bin: "970426",
    code: "MSB",
    vietqrCode: "msb",
    appId: "msb",
    name: "Ngân hàng TMCP Hàng Hải Việt Nam",
    shortName: "MSB",
    logo: "https://cdn.vietqr.io/img/MSB.png",
    deeplinkSupported: false,
  },
  {
    bin: "970443",
    code: "SHB",
    vietqrCode: "shb",
    appId: "shb",
    name: "Ngân hàng TMCP Sài Gòn - Hà Nội",
    shortName: "SHB",
    logo: "https://cdn.vietqr.io/img/SHB.png",
  },
  {
    bin: "546034",
    code: "CAKE",
    vietqrCode: "cake",
    appId: "cake",
    name: "Ngân hàng số CAKE by VPBank",
    shortName: "CAKE",
    logo: "https://cdn.vietqr.io/img/CAKE.png",
  },
  {
    bin: "963388",
    code: "TIMO",
    vietqrCode: "timo",
    appId: "timo",
    name: "Ngân hàng số Timo by Ban Viet",
    shortName: "Timo",
    logo: "https://cdn.vietqr.io/img/TIMO.png",
  },
];

export const SENDER_BANK_APPS: BankInfo[] = VIETNAM_BANKS.filter(
  (b) => !b.isWallet && b.deeplinkSupported !== false,
);

export function isMoMoBin(bin: string | null | undefined): boolean {
  if (!bin) return false;
  const upper = bin.trim().toUpperCase();
  return upper === "971025" || upper === "MOMO";
}

export function isZaloPayBin(bin: string | null | undefined): boolean {
  if (!bin) return false;
  const upper = bin.trim().toUpperCase();
  return upper === "971101" || upper === "ZALOPAY";
}

export function isWalletBin(bin: string | null | undefined): boolean {
  return isMoMoBin(bin) || isZaloPayBin(bin);
}

export function resolveVietQrBin(
  bankBin: string | null | undefined,
): string | null {
  if (!bankBin) return null;
  const trimmed = bankBin.trim();
  if (!trimmed) return null;
  if (isMoMoBin(trimmed)) return "971025";
  if (isZaloPayBin(trimmed)) return "971101";
  const found = getBankByBinOrCode(trimmed);
  if (found) return found.bin;
  return /^\d{6}$/.test(trimmed) ? trimmed : null;
}

export function getBankByBinOrCode(
  binOrCode: string | null | undefined,
): BankInfo | undefined {
  if (!binOrCode) return undefined;
  const normalized = binOrCode.trim().toUpperCase();
  if (normalized === "971025" || normalized === "MOMO") {
    return VIETNAM_BANKS.find((b) => b.bin === "971025");
  }
  if (normalized === "971101" || normalized === "ZALOPAY") {
    return VIETNAM_BANKS.find((b) => b.bin === "971101");
  }
  return VIETNAM_BANKS.find(
    (bank) =>
      bank.bin.toUpperCase() === normalized ||
      bank.vietqrCode.toUpperCase() === normalized ||
      bank.code.toUpperCase() === normalized,
  );
}

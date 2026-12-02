export interface BankInfo {
  bin: string;
  code: string;
  appId: string;
  name: string;
  shortName: string;
  isWallet?: boolean;
}

export const VIETNAM_BANKS: BankInfo[] = [
  { bin: "971025", code: "MOMO", appId: "momo", name: "Ví điện tử MoMo", shortName: "MoMo", isWallet: true },
  { bin: "970422", code: "MB", appId: "mb", name: "Ngân hàng TMCP Quân đội", shortName: "MBBank" },
  { bin: "970436", code: "VCB", appId: "vcb", name: "Ngân hàng TMCP Ngoại thương Việt Nam", shortName: "Vietcombank" },
  { bin: "970407", code: "TCB", appId: "tcb", name: "Ngân hàng TMCP Kỹ thương Việt Nam", shortName: "Techcombank" },
  { bin: "970416", code: "ACB", appId: "acb", name: "Ngân hàng TMCP Á Châu", shortName: "ACB" },
  { bin: "970418", code: "BIDV", appId: "bidv", name: "Ngân hàng TMCP Đầu tư và Phát triển Việt Nam", shortName: "BIDV" },
  { bin: "970423", code: "TPB", appId: "tpb", name: "Ngân hàng TMCP Tiên Phong", shortName: "TPBank" },
  { bin: "970432", code: "VPB", appId: "vpb", name: "Ngân hàng TMCP Việt Nam Thịnh Vượng", shortName: "VPBank" },
  { bin: "970415", code: "ICB", appId: "icb", name: "Ngân hàng TMCP Công thương Việt Nam", shortName: "VietinBank" },
  { bin: "970403", code: "STB", appId: "stb", name: "Ngân hàng TMCP Sài Gòn Thương Tín", shortName: "Sacombank" },
  { bin: "970441", code: "VIB", appId: "vib", name: "Ngân hàng TMCP Quốc tế Việt Nam", shortName: "VIB" },
  { bin: "546034", code: "CAKE", appId: "cake", name: "Ngân hàng số CAKE by VPBank", shortName: "CAKE" },
  { bin: "970405", code: "VBA", appId: "vba", name: "Ngân hàng Nông nghiệp và Phát triển Nông thôn", shortName: "Agribank" },
  { bin: "970437", code: "HDB", appId: "hdb", name: "Ngân hàng TMCP Phát triển TP.HCM", shortName: "HDBank" },
  { bin: "970448", code: "OCB", appId: "ocb", name: "Ngân hàng TMCP Phương Đông", shortName: "OCB" },
  { bin: "970426", code: "MSB", appId: "msb", name: "Ngân hàng TMCP Hàng Hải Việt Nam", shortName: "MSB" },
  { bin: "970443", code: "SHB", appId: "shb", name: "Ngân hàng TMCP Sài Gòn - Hà Nội", shortName: "SHB" },
  { bin: "963388", code: "TIMO", appId: "timo", name: "Ngân hàng số Timo by Ban Viet", shortName: "Timo" },
];

export const SENDER_BANK_APPS: BankInfo[] = VIETNAM_BANKS.filter(
  (b) => !b.isWallet
);

export function getBankByBin(bin: string | null | undefined): BankInfo | undefined {
  if (!bin) return undefined;
  return VIETNAM_BANKS.find((bank) => bank.bin === bin);
}

export function isPhoneNumber(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^0\d{9}$/.test(value.trim());
}

export interface VietQRParams {
  bankBin: string;
  accountNo: string;
  amount?: number;
  description?: string;
}

function formatTLV(tag: string, value: string): string {
  const length = String(value.length).padStart(2, "0");
  return `${tag}${length}${value}`;
}

export function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9\s._-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF).
 */
export function computeCRC16CCITT(payload: string): string {
  let crc = 0xffff;

  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Generates an EMVCo / Napas 247 VietQR payload string without external API calls.
 */
export function generateVietQRString({
  bankBin,
  accountNo,
  amount,
  description,
}: VietQRParams): string {
  const cleanBin = bankBin.trim();
  const cleanAccountNo = accountNo.trim();
  const roundedAmount = amount !== undefined ? Math.round(amount) : 0;

  const beneficiaryInfo =
    formatTLV("00", cleanBin) + formatTLV("01", cleanAccountNo);

  const merchantAccountInfo =
    formatTLV("00", "A000000727") +
    formatTLV("01", beneficiaryInfo) +
    formatTLV("02", "QRIBFTTA");

  const parts: string[] = [
    formatTLV("00", "01"), // Payload Format Indicator
    formatTLV("01", roundedAmount > 0 ? "12" : "11"), // Dynamic vs Static QR
    formatTLV("38", merchantAccountInfo), // Napas 247 Merchant Account Info
    formatTLV("53", "704"), // Currency: VND
  ];

  if (roundedAmount > 0) {
    parts.push(formatTLV("54", String(roundedAmount)));
  }

  parts.push(formatTLV("58", "VN")); // Country Code

  if (description) {
    const cleanDescription = stripVietnameseDiacritics(description).slice(
      0,
      50,
    );
    if (cleanDescription.length > 0) {
      parts.push(formatTLV("62", formatTLV("08", cleanDescription)));
    }
  }

  const payloadWithoutCrc = `${parts.join("")}6304`;
  const crc = computeCRC16CCITT(payloadWithoutCrc);

  return `${payloadWithoutCrc}${crc}`;
}

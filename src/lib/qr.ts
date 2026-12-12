import qrcode from "qrcode-generator";

// Turns text into a QR code, as rows of "0" (light) and "1" (dark) characters.
// Generated entirely on this server. The text is NEVER sent to any other website:
// for the 2FA setup it contains the user's secret key, so an online QR service would
// leak it. The page draws these rows itself as a plain SVG (no HTML injection).
export function qrRows(text: string): string[] {
  if (!text || text.length > 1000) throw new Error("QR text must be 1 to 1000 characters");
  const qr = qrcode(0, "M"); // automatic size, medium error correction
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const rows: string[] = [];
  for (let r = 0; r < n; r++) {
    let line = "";
    for (let c = 0; c < n; c++) line += qr.isDark(r, c) ? "1" : "0";
    rows.push(line);
  }
  return rows;
}

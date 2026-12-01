// Foto hero lumba-lumba disimpan di repo sebagai base64 TEKS
// (dolphin-hero.webp.b64) karena jalur push ke GitHub di sini hanya
// menerima file teks — file biner .webp tidak bisa ikut. Script ini
// mengembalikan .webp-nya saat build (prebuild), kalau belum ada.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const webp = join(dir, "dolphin-hero.webp");
const b64 = join(dir, "dolphin-hero.webp.b64");
if (!existsSync(webp) && existsSync(b64)) {
  writeFileSync(webp, Buffer.from(readFileSync(b64, "utf8").trim(), "base64"));
  console.log("decode-hero: dolphin-hero.webp dipulihkan dari .b64");
} else {
  console.log("decode-hero: dolphin-hero.webp sudah ada, lewati");
}

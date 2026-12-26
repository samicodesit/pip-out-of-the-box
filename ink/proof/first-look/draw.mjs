import sharp from "sharp";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const file = name => new URL(name, import.meta.url);
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const source = sha256(await readFile(file("draw.mjs")));
const commitment = (await readFile(file("source.sha256"), "utf8")).trim();
if (source !== commitment) throw new Error("Source commitment mismatch");

const banks = [
  "M26 303 C44 302 59 305 75 302 Q91 298 104 294 C116 290 130 289 142 290 S163 292 177 292 H276",
  "M316 184 H358 C377 184 387 186 403 185 S436 182 452 183 Q466 184 482 184",
  "M537 207 C552 206 568 208 585 207 Q608 205 624 207 C644 210 670 206 690 207"
];
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="416" viewBox="0 0 720 416">',
  '<rect width="720" height="416" fill="white"/>',
  '<g fill="none" stroke="black" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">',
  ...banks.map(d => '<path d="' + d + '"/>'),
  '</g></svg>'
].join("");
const png = await sharp(Buffer.from(svg)).removeAlpha().png().toBuffer();
await writeFile(file("drawing.png"), png, { flag: "wx" });
const manifest = {
  sha256: { "draw.mjs": source, "drawing.png": sha256(png) }
};
await writeFile(file("manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });

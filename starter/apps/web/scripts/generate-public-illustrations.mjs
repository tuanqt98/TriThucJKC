// Offline derivatives of the six public DEMO illustrations. Never reads private uploads.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const sourceDir = path.join(root, "public/images/dashboard-demo");
  const outputDir = path.join(sourceDir, "responsive");
  await fs.mkdir(outputDir, { recursive: true });
  const manifest = {};
  for (const name of [
    "offset",
    "quality",
    "flexo",
    "finishing",
    "prepress",
    "digital",
  ]) {
    const source = await fs.readFile(path.join(sourceDir, `${name}.webp`));
    const { width } = await sharp(source).metadata();
    const widths = [
      ...new Set([96, 192, 384, 640, 960, width].filter((w) => w <= width)),
    ];
    const variants = [];
    for (const size of widths) {
      // Resample to display size without adding a second lossy compression step.
      const bytes = await sharp(source)
        .resize({ width: size, withoutEnlargement: true })
        .webp({ lossless: true })
        .toBuffer();
      // A derivative must save bytes; larger requests can use the original.
      if (size !== width && bytes.length >= source.length) continue;
      // At native size keep the original if lossless re-encoding would be larger.
      const output =
        size === width && source.length < bytes.length ? source : bytes;
      const hash = crypto
        .createHash("sha256")
        .update(output)
        .digest("hex")
        .slice(0, 16);
      const file = `${name}-${size}-${hash}.webp`;
      await fs.writeFile(path.join(outputDir, file), output);
      variants.push({
        width: size,
        src: `/images/dashboard-demo/responsive/${file}`,
      });
    }
    manifest[`/images/dashboard-demo/${name}.webp`] = variants;
  }
  await fs.writeFile(
    path.join(root, "lib/public-illustrations.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  console.log(
    "Public lossless responsive derivatives generated. Originals retained.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

import type { ImageLoaderProps } from "next/image";
import manifest from "./public-illustrations.json";

// A static allowlist, not an optimizer or proxy for authenticated attachments.
export function publicIllustrationLoader({
  src,
  width,
}: ImageLoaderProps): string {
  const variants = (
    manifest as Record<string, { width: number; src: string }[]>
  )[src];
  if (!variants) throw new Error("Unknown public illustration");
  return (
    variants.find((variant) => variant.width >= width) ||
    variants[variants.length - 1]
  ).src;
}

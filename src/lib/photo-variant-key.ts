export function photoVariantKey(filename: string, size: "thumbnail" | "preview") {
  return `${size}s/${filename}.webp`;
}

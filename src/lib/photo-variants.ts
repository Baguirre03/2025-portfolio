import sharp from "sharp";
import { uploadObject } from "@/lib/r2";
import { photoVariantKey } from "@/lib/photo-variant-key";

export async function uploadPhotoVariants(
  bucket: string,
  filename: string,
  original: Buffer,
): Promise<void> {
  const image = sharp(original, { failOn: "error" }).rotate();
  const [thumbnail, preview] = await Promise.all([
    image.clone().resize({ width: 640, withoutEnlargement: true }).webp({ quality: 76 }).toBuffer(),
    image.clone().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
  ]);

  await Promise.all([
    uploadObject(bucket, photoVariantKey(filename, "thumbnail"), thumbnail, {
      contentType: "image/webp",
      cacheControl: "public, max-age=31536000, immutable",
    }),
    uploadObject(bucket, photoVariantKey(filename, "preview"), preview, {
      contentType: "image/webp",
      cacheControl: "public, max-age=31536000, immutable",
    }),
  ]);
}

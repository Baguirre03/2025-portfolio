import type { Photo } from "./types";

export function getPhotoImageSrc(
  photo: Pick<Photo, "bucket" | "public_url" | "thumbnail_url" | "preview_url">,
  width: 640 | 1920,
): string {
  const variantUrl = width === 640 ? photo.thumbnail_url : photo.preview_url;
  if (variantUrl) return variantUrl;

  if (process.env.NODE_ENV === "development" && photo.bucket === "photos-public") {
    return `https://benaguirre.dev/_next/image?url=${encodeURIComponent(photo.public_url)}&w=${width}&q=75`;
  }

  return photo.public_url;
}

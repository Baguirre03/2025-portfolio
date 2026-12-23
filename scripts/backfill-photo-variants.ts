/** Create compact R2 display copies for photos uploaded before variants existed. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { getR2BucketName, getR2Client, PRIVATE_BUCKET, PUBLIC_BUCKET } from "@/lib/r2";
import { photoVariantKey } from "@/lib/photo-variant-key";
import { uploadPhotoVariants } from "@/lib/photo-variants";

for (const line of readFileSync(resolve(process.cwd(), ".env.local"), "utf8").split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const separator = trimmed.indexOf("=");
  if (separator < 0) continue;
  const name = trimmed.slice(0, separator).trim();
  const value = trimmed.slice(separator + 1).trim().replace(/^(["'])(.*)\1$/, "$2");
  if (!process.env[name]) process.env[name] = value;
}

const client = getR2Client();
const photos: { bucket: string; filename: string }[] = [];

for (const bucket of [PUBLIC_BUCKET, PRIVATE_BUCKET]) {
  const r2Bucket = getR2BucketName(bucket);
  let continuationToken: string | undefined;
  do {
    const page = await client.send(new ListObjectsV2Command({
      Bucket: r2Bucket,
      ContinuationToken: continuationToken,
    }));
    for (const item of page.Contents ?? []) {
      if (item.Key && !item.Key.includes("/")) {
        photos.push({ bucket, filename: item.Key });
      }
    }
    continuationToken = page.NextContinuationToken;
  } while (continuationToken);
}

console.log(`Found ${photos.length} original photos.`);
let completed = 0;
let skipped = 0;
const failures: string[] = [];
let next = 0;

async function exists(bucket: string, key: string) {
  try {
    await client.send(new HeadObjectCommand({ Bucket: getR2BucketName(bucket), Key: key }));
    return true;
  } catch (error) {
    if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) {
      return false;
    }
    throw error;
  }
}

async function worker() {
  while (next < photos.length) {
    const { bucket, filename } = photos[next++];
    try {
      const [hasThumbnail, hasPreview] = await Promise.all([
        exists(bucket, photoVariantKey(filename, "thumbnail")),
        exists(bucket, photoVariantKey(filename, "preview")),
      ]);
      if (hasThumbnail && hasPreview) {
        skipped++;
        continue;
      }
      const response = await client.send(new GetObjectCommand({
        Bucket: getR2BucketName(bucket), Key: filename,
      }));
      if (!response.Body) throw new Error("Empty object body");
      const original = Buffer.from(await response.Body.transformToByteArray());
      await uploadPhotoVariants(bucket, filename, original);
      completed++;
      if (completed % 25 === 0) console.log(`Created variants for ${completed} photos.`);
    } catch (error) {
      console.error(`Failed to process ${bucket}/${filename}:`, error);
      failures.push(`${bucket}/${filename}`);
    }
  }
}

await Promise.all(Array.from({ length: 8 }, () => worker()));
console.log(`Done: ${completed} created, ${skipped} already present, ${failures.length} failed.`);
if (failures.length > 0) process.exitCode = 1;

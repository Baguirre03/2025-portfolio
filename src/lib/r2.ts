import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Visibility labels stored in Postgres — not R2 bucket names. */
export const PUBLIC_BUCKET = "photos-public";
export const PRIVATE_BUCKET = "photos-private";

export const PHOTO_BUCKETS = [PUBLIC_BUCKET, PRIVATE_BUCKET] as const;
export type PhotoBucket = (typeof PHOTO_BUCKETS)[number];

export function isPhotoBucket(value: string): value is PhotoBucket {
  return PHOTO_BUCKETS.includes(value as PhotoBucket);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function getR2Config() {
  return {
    accountId: requireEnv("R2_ACCOUNT_ID"),
    accessKeyId: requireEnv("R2_ACCESS_KEY_ID"),
    secretAccessKey: requireEnv("R2_SECRET_ACCESS_KEY"),
    publicBucketName: requireEnv("R2_PUBLIC_BUCKET_NAME"),
    privateBucketName: requireEnv("R2_PRIVATE_BUCKET_NAME"),
    publicUrl: requireEnv("R2_PUBLIC_URL").replace(/\/$/, ""),
  };
}

let client: S3Client | null = null;

export function getR2Client(): S3Client {
  if (!client) {
    const { accountId, accessKeyId, secretAccessKey } = getR2Config();
    client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }
  return client;
}

/** Map Postgres visibility bucket to the actual R2 bucket name. */
export function getR2BucketName(visibilityBucket: string): string {
  const { publicBucketName, privateBucketName } = getR2Config();
  if (visibilityBucket === PUBLIC_BUCKET) return publicBucketName;
  if (visibilityBucket === PRIVATE_BUCKET) return privateBucketName;
  throw new Error(`Unknown visibility bucket: ${visibilityBucket}`);
}

export function getObjectKey(filename: string): string {
  return filename;
}

export function getPublicObjectUrl(
  visibilityBucket: string,
  filename: string,
): string {
  if (visibilityBucket !== PUBLIC_BUCKET) {
    throw new Error("Public URLs are only available for public photos");
  }
  const { publicUrl } = getR2Config();
  return `${publicUrl}/${filename}`;
}

export function isR2PublicUrl(url: string): boolean {
  const { publicUrl } = getR2Config();
  return url.startsWith(`${publicUrl}/`);
}

export async function objectExists(
  visibilityBucket: string,
  filename: string,
): Promise<boolean> {
  const r2Bucket = getR2BucketName(visibilityBucket);
  try {
    await getR2Client().send(
      new HeadObjectCommand({
        Bucket: r2Bucket,
        Key: getObjectKey(filename),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export async function uploadObject(
  visibilityBucket: string,
  filename: string,
  body: Buffer | Uint8Array,
  options: { contentType: string; cacheControl?: string },
): Promise<void> {
  const r2Bucket = getR2BucketName(visibilityBucket);
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: r2Bucket,
      Key: getObjectKey(filename),
      Body: body,
      ContentType: options.contentType,
      CacheControl: options.cacheControl ?? "public, max-age=3600",
    }),
  );
}

export async function deleteObject(
  visibilityBucket: string,
  filename: string,
): Promise<void> {
  const r2Bucket = getR2BucketName(visibilityBucket);
  await getR2Client().send(
    new DeleteObjectCommand({
      Bucket: r2Bucket,
      Key: getObjectKey(filename),
    }),
  );
}

export async function moveObject(
  fromVisibility: string,
  toVisibility: string,
  filename: string,
): Promise<string> {
  const sourceR2Bucket = getR2BucketName(fromVisibility);
  const destR2Bucket = getR2BucketName(toVisibility);
  const key = getObjectKey(filename);

  await getR2Client().send(
    new CopyObjectCommand({
      Bucket: destR2Bucket,
      CopySource: `${sourceR2Bucket}/${key}`,
      Key: key,
      CacheControl: "public, max-age=3600",
    }),
  );

  await deleteObject(fromVisibility, filename);

  if (toVisibility === PUBLIC_BUCKET) {
    return getPublicObjectUrl(toVisibility, filename);
  }

  // Private photos have no public URL; store a stable placeholder path.
  return `private://${filename}`;
}

export async function createSignedUrl(
  visibilityBucket: string,
  filename: string,
  expiresIn = 3600,
): Promise<string> {
  const r2Bucket = getR2BucketName(visibilityBucket);
  const command = new GetObjectCommand({
    Bucket: r2Bucket,
    Key: getObjectKey(filename),
  });
  return getSignedUrl(getR2Client(), command, { expiresIn });
}

export async function downloadObject(
  visibilityBucket: string,
  filename: string,
): Promise<Buffer> {
  const r2Bucket = getR2BucketName(visibilityBucket);
  const response = await getR2Client().send(
    new GetObjectCommand({
      Bucket: r2Bucket,
      Key: getObjectKey(filename),
    }),
  );

  if (!response.Body) {
    throw new Error(
      `Empty response when downloading ${visibilityBucket}/${filename}`,
    );
  }

  return Buffer.from(await response.Body.transformToByteArray());
}

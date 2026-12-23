/**
 * One-time migration: Supabase Storage -> Cloudflare R2
 *
 * Usage:
 *   npx tsx scripts/migrate-supabase-to-r2.ts
 *
 * Required env vars:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   R2_ACCOUNT_ID
 *   R2_ACCESS_KEY_ID
 *   R2_SECRET_ACCESS_KEY
 *   R2_PUBLIC_BUCKET_NAME
 *   R2_PRIVATE_BUCKET_NAME
 *   R2_PUBLIC_URL
 *
 * Idempotent: skips photos whose object already exists in R2 and whose
 * public_url is already updated.
 */

import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { createClient } from "@supabase/supabase-js";
import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const PUBLIC_VISIBILITY = "photos-public";
const PRIVATE_VISIBILITY = "photos-private";

function loadEnvLocal() {
  const envPath = resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;

  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvLocal();

type PhotoRow = {
  id: string;
  filename: string;
  bucket: string;
  public_url: string;
  mime_type: string | null;
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function getR2BucketName(
  visibilityBucket: string,
  publicBucketName: string,
  privateBucketName: string,
): string {
  if (visibilityBucket === PUBLIC_VISIBILITY) return publicBucketName;
  if (visibilityBucket === PRIVATE_VISIBILITY) return privateBucketName;
  throw new Error(`Unknown visibility bucket: ${visibilityBucket}`);
}

function getExpectedStoredUrl(
  publicUrlBase: string,
  visibilityBucket: string,
  filename: string,
): string {
  if (visibilityBucket === PUBLIC_VISIBILITY) {
    return `${publicUrlBase}/${filename}`;
  }
  return `private://${filename}`;
}

function isAlreadyMigrated(
  photo: PhotoRow,
  publicUrlBase: string,
  existsInR2: boolean,
): boolean {
  if (!existsInR2) return false;

  if (photo.bucket === PUBLIC_VISIBILITY) {
    return photo.public_url === `${publicUrlBase}/${photo.filename}`;
  }

  return photo.public_url === `private://${photo.filename}`;
}

async function main() {
  const supabaseUrl = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const supabaseServiceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  const accountId = requireEnv("R2_ACCOUNT_ID");
  const accessKeyId = requireEnv("R2_ACCESS_KEY_ID");
  const secretAccessKey = requireEnv("R2_SECRET_ACCESS_KEY");
  const publicBucketName = requireEnv("R2_PUBLIC_BUCKET_NAME");
  const privateBucketName = requireEnv("R2_PRIVATE_BUCKET_NAME");
  const publicUrlBase = requireEnv("R2_PUBLIC_URL").replace(/\/$/, "");

  const supabase = createClient(supabaseUrl, supabaseServiceKey);
  const r2 = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });

  // Supabase limits the number of rows returned by a single request.
  const rows: PhotoRow[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("photos")
      .select("id, filename, bucket, public_url, mime_type")
      .order("uploaded_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Failed to fetch photos at offset ${offset}: ${error.message}`);
    }

    const page = (data ?? []) as PhotoRow[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  console.log(`Found ${rows.length} photo records to process.`);

  let migrated = 0;
  let skipped = 0;
  let failed = 0;

  async function migratePhoto(photo: PhotoRow) {
    const r2Bucket = getR2BucketName(
      photo.bucket,
      publicBucketName,
      privateBucketName,
    );
    const key = photo.filename;
    const expectedUrl = getExpectedStoredUrl(
      publicUrlBase,
      photo.bucket,
      photo.filename,
    );

    let existsInR2 = false;
    try {
      await r2.send(
        new HeadObjectCommand({
          Bucket: r2Bucket,
          Key: key,
        }),
      );
      existsInR2 = true;
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } })
        .$metadata?.httpStatusCode;
      if (status !== 404) throw error;
    }

    if (isAlreadyMigrated(photo, publicUrlBase, existsInR2)) {
      console.log(`SKIP  ${photo.id}  ${r2Bucket}/${key}  (already in R2)`);
      skipped++;
      return;
    }

    try {
      if (!existsInR2) {
        const { data: fileData, error: downloadError } = await supabase.storage
          .from(photo.bucket)
          .download(photo.filename);

        if (downloadError || !fileData) {
          throw new Error(
            downloadError?.message ?? "Failed to download from Supabase Storage",
          );
        }

        const buffer = Buffer.from(await fileData.arrayBuffer());

        await r2.send(
          new PutObjectCommand({
            Bucket: r2Bucket,
            Key: key,
            Body: buffer,
            ContentType: photo.mime_type ?? "application/octet-stream",
            CacheControl: "public, max-age=3600",
          }),
        );

        console.log(`UPLOAD ${photo.id}  ${r2Bucket}/${key}`);
      } else {
        console.log(
          `OBJECT ${photo.id}  ${r2Bucket}/${key}  (exists, updating DB URL only)`,
        );
      }

      const { error: updateError } = await supabase
        .from("photos")
        .update({ public_url: expectedUrl })
        .eq("id", photo.id);

      if (updateError) {
        throw new Error(updateError.message);
      }

      migrated++;
    } catch (err) {
      failed++;
      const message =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null
            ? JSON.stringify(err)
            : String(err);
      console.error(`FAIL  ${photo.id}  ${r2Bucket}/${key}  ${message}`);
    }
  }

  let nextIndex = 0;
  async function worker() {
    while (nextIndex < rows.length) {
      await migratePhoto(rows[nextIndex++]);
    }
  }
  await Promise.all(Array.from({ length: 4 }, () => worker()));

  console.log("\nMigration complete.");
  console.log(`  Migrated: ${migrated}`);
  console.log(`  Skipped:  ${skipped}`);
  console.log(`  Failed:   ${failed}`);

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

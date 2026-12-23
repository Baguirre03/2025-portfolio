import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { v4 as uuidv4 } from "uuid";
import {
  createSignedUrl,
  getPublicObjectUrl,
  PRIVATE_BUCKET,
  PUBLIC_BUCKET,
  uploadObject,
  deleteObject,
} from "@/lib/r2";
import { ALLOWED_FILE_TYPES, MAX_FILE_SIZE } from "@/lib/upload";
import { photoVariantKey } from "@/lib/photo-variant-key";
import { uploadPhotoVariants } from "@/lib/photo-variants";

export async function POST(request: Request) {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set({ name, value, ...options }),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const role = user?.app_metadata?.role as string | undefined;
  if (!user || role !== "admin") {
    return NextResponse.json(
      { success: false, error: "Not authorized" },
      { status: 403 },
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json(
      { success: false, error: "File is required" },
      { status: 400 },
    );
  }

  if (!ALLOWED_FILE_TYPES.includes(file.type)) {
    return NextResponse.json(
      {
        success: false,
        error: `Unsupported file type. Allowed: ${ALLOWED_FILE_TYPES.join(
          ", ",
        )}`,
      },
      { status: 400 },
    );
  }

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { success: false, error: "File exceeds maximum size (20MB)" },
      { status: 400 },
    );
  }

  const isPublicParam = formData.get("isPublic");
  const isPublic =
    typeof isPublicParam === "string"
      ? isPublicParam === "true"
      : Boolean(isPublicParam);
  const title = (formData.get("title") as string | null)?.trim() ?? "";
  const description =
    (formData.get("description") as string | null)?.trim() ?? "";
  const rollNumberRaw = formData.get("rollNumber") as string | null;
  const rollNumber = rollNumberRaw ? parseInt(rollNumberRaw, 10) : null;
  const publishedDate =
    (formData.get("publishedDate") as string | null)?.trim() || null;

  const bucket = isPublic ? PUBLIC_BUCKET : PRIVATE_BUCKET;
  const fileExt = file.name.split(".").pop();
  const fileName = `${uuidv4()}${fileExt ? `.${fileExt}` : ""}`;

  try {
    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const variantKeys = [
      photoVariantKey(fileName, "thumbnail"),
      photoVariantKey(fileName, "preview"),
    ];
    const cleanup = () => Promise.allSettled(
      [fileName, ...variantKeys].map((key) => deleteObject(bucket, key)),
    );
    try {
      await uploadPhotoVariants(bucket, fileName, fileBuffer);
      await uploadObject(bucket, fileName, fileBuffer, {
        contentType: file.type,
        cacheControl: "public, max-age=3600",
      });
    } catch (error) {
      await cleanup();
      throw error;
    }

    const storedUrl =
      bucket === PUBLIC_BUCKET
        ? getPublicObjectUrl(bucket, fileName)
        : `private://${fileName}`;

    const { data: photoRecord, error: insertError } = await supabase
      .from("photos")
      .insert([
        {
          filename: fileName,
          public_url: storedUrl,
          title: title || file.name,
          description,
          file_size: file.size,
          mime_type: file.type,
          bucket,
          uploaded_at: new Date().toISOString(),
          roll_number: Number.isFinite(rollNumber) ? rollNumber : null,
          published_date: publishedDate,
        },
      ])
      .select()
      .single();

    if (insertError) {
      await cleanup();
      throw insertError;
    }

    const responseUrl =
      bucket === PRIVATE_BUCKET
        ? await createSignedUrl(bucket, fileName, 60 * 60)
        : storedUrl;

    return NextResponse.json(
      {
        success: true,
        photo: photoRecord,
        publicUrl: responseUrl,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Failed to upload photo";

    return NextResponse.json(
      { success: false, error: errorMessage },
      { status: 500 },
    );
  }
}

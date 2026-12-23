import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import {
  createSignedUrl,
  deleteObject,
  getPublicObjectUrl,
  isPhotoBucket,
  moveObject,
  PRIVATE_BUCKET,
} from "@/lib/r2";
import { photoVariantKey } from "@/lib/photo-variant-key";

/** Tolerate only absent variants: any other failure could leave a public copy of a private photo. */
async function moveVariant(from: string, to: string, key: string) {
  try {
    await moveObject(from, to, key);
  } catch (error) {
    if ((error as { name?: string }).name !== "NoSuchKey") throw error;
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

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
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const body = await request.json();

  const allowed: Record<string, unknown> = {};
  if (typeof body.title === "string") allowed.title = body.title.trim();
  if (typeof body.description === "string")
    allowed.description = body.description.trim();
  if (body.roll_number === null || typeof body.roll_number === "number")
    allowed.roll_number = body.roll_number;
  if (body.published_date === null || typeof body.published_date === "string")
    allowed.published_date = body.published_date || null;
  if (Array.isArray(body.tags))
    allowed.tags = body.tags
      .filter(
        (t: unknown) => typeof t === "string" && t.trim().length > 0,
      )
      .map((t: string) => t.trim().toLowerCase());

  const newBucket =
    typeof body.bucket === "string" && isPhotoBucket(body.bucket)
      ? body.bucket
      : null;

  if (Object.keys(allowed).length === 0 && !newBucket) {
    return NextResponse.json(
      { error: "No valid fields to update" },
      { status: 400 },
    );
  }

  const adminClient = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      cookies: {
        getAll() {
          return [];
        },
        setAll() {},
      },
    },
  );

  if (newBucket) {
    const { data: current } = await adminClient
      .from("photos")
      .select("filename, bucket")
      .eq("id", id)
      .single();

    if (current && current.bucket !== newBucket) {
      await Promise.all([
        moveVariant(current.bucket, newBucket, photoVariantKey(current.filename, "thumbnail")),
        moveVariant(current.bucket, newBucket, photoVariantKey(current.filename, "preview")),
      ]);
      const publicUrl = await moveObject(
        current.bucket,
        newBucket,
        current.filename,
      );

      allowed.bucket = newBucket;
      allowed.public_url = publicUrl;
    }
  }

  const { data, error } = await adminClient
    .from("photos")
    .update(allowed)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("Error updating photo:", error);
    return NextResponse.json(
      { error: "Failed to update photo" },
      { status: 500 },
    );
  }

  let photo = data;
  const thumbnailKey = photoVariantKey(photo.filename, "thumbnail");
  const previewKey = photoVariantKey(photo.filename, "preview");
  if (photo.bucket === PRIVATE_BUCKET) {
    const [signedUrl, thumbnailUrl, previewUrl] = await Promise.all([
      createSignedUrl(photo.bucket, photo.filename, 60 * 60),
      createSignedUrl(photo.bucket, thumbnailKey, 60 * 60),
      createSignedUrl(photo.bucket, previewKey, 60 * 60),
    ]);
    photo = { ...photo, public_url: signedUrl, thumbnail_url: thumbnailUrl, preview_url: previewUrl };
  } else {
    photo = {
      ...photo,
      thumbnail_url: getPublicObjectUrl(photo.bucket, thumbnailKey),
      preview_url: getPublicObjectUrl(photo.bucket, previewKey),
    };
  }

  return NextResponse.json({ photo });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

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
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const adminClient = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      cookies: {
        getAll() {
          return [];
        },
        setAll() {},
      },
    },
  );

  const { data: photo, error: fetchError } = await adminClient
    .from("photos")
    .select("filename, bucket")
    .eq("id", id)
    .single();

  if (fetchError || !photo) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }

  await Promise.all([
    deleteObject(photo.bucket, photo.filename),
    deleteObject(photo.bucket, photoVariantKey(photo.filename, "thumbnail")),
    deleteObject(photo.bucket, photoVariantKey(photo.filename, "preview")),
  ]);

  const { error: deleteError } = await adminClient
    .from("photos")
    .delete()
    .eq("id", id);

  if (deleteError) {
    console.error("Error deleting photo:", deleteError);
    return NextResponse.json(
      { error: "Failed to delete photo" },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true });
}

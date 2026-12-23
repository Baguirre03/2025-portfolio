import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createSignedUrl, getPublicObjectUrl, PRIVATE_BUCKET } from "@/lib/r2";
import { photoVariantKey } from "@/lib/photo-variant-key";
import type { Photo } from "@/lib/types";

const DEFAULT_LIMIT = 24;
const MAX_LIMIT = 50;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const limitParam = Number.parseInt(searchParams.get("limit") ?? "", 10);
    const limit =
      Number.isFinite(limitParam) && limitParam > 0
        ? Math.min(limitParam, MAX_LIMIT)
        : DEFAULT_LIMIT;
    const cursorParam = Number.parseInt(searchParams.get("cursor") ?? "", 10);
    const cursor =
      Number.isFinite(cursorParam) && cursorParam >= 0 ? cursorParam : 0;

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

    const from = cursor;
    const to = cursor + limit - 1;

    const { data: photos, error } = await supabase
      .from("photos")
      .select("*")
      .order("uploaded_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);

    if (error) throw error;

    const hasMore = (photos?.length ?? 0) === limit;
    const items = photos ?? [];
    const nextCursor = hasMore ? cursor + limit : null;

    const result = await Promise.all(
      items.map(async (p: Photo) => {
        const thumbnailKey = photoVariantKey(p.filename, "thumbnail");
        const previewKey = photoVariantKey(p.filename, "preview");
        if (p.bucket !== PRIVATE_BUCKET) {
          return {
            ...p,
            thumbnail_url: getPublicObjectUrl(p.bucket, thumbnailKey),
            preview_url: getPublicObjectUrl(p.bucket, previewKey),
          };
        }
        if (role !== "admin") return null;
        try {
          const [signedUrl, thumbnailUrl, previewUrl] = await Promise.all([
            createSignedUrl(p.bucket, p.filename, 60 * 60),
            createSignedUrl(p.bucket, thumbnailKey, 60 * 60),
            createSignedUrl(p.bucket, previewKey, 60 * 60),
          ]);
          return { ...p, public_url: signedUrl, thumbnail_url: thumbnailUrl, preview_url: previewUrl };
        } catch (error) {
          console.error("Failed to sign private photo URL:", error);
          return null;
        }
      }),
    );

    const cacheControl =
      role === "admin"
        ? "private, no-store, max-age=0"
        : "public, s-maxage=60, stale-while-revalidate=300, max-age=60";

    return NextResponse.json(
      { photos: result.filter((photo) => photo !== null), nextCursor },
      { headers: { "Cache-Control": cacheControl } },
    );
  } catch (error) {
    console.error("Error fetching photos:", error);
    return NextResponse.json(
      { error: "Failed to load photos" },
      { status: 500 },
    );
  }
}

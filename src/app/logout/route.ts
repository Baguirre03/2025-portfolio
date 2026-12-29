import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

async function signOut() {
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
            cookieStore.set({ name, value, ...options })
          );
        },
      },
    }
  );

  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) throw error;
}

/** Lets you log out by visiting /logout, without letting other sites trigger it. */
export async function GET(request: Request) {
  const noStore = { "Cache-Control": "no-store" };

  // Browsers may preload a URL while it is still being typed; wait for the real visit.
  if (/prefetch|prerender/.test(request.headers.get("sec-purpose") ?? "")) {
    return new NextResponse(null, { status: 503, headers: noStore });
  }

  // "none" means typed or bookmarked; "same-origin" means a link on this site.
  const site = request.headers.get("sec-fetch-site");
  if (site !== "none" && site !== "same-origin") {
    return new NextResponse("To log out, type this address into your browser directly.", {
      status: 403,
      headers: noStore,
    });
  }

  try {
    await signOut();
  } catch {
    return new NextResponse("Failed to log out. Please try again.", {
      status: 500,
      headers: noStore,
    });
  }
  return new NextResponse(null, { status: 303, headers: { ...noStore, Location: "/" } });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    await signOut();
    return NextResponse.json(
      { success: true },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to sign out" },
      { status: 500 }
    );
  }
}

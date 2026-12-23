import { NextResponse } from "next/server";

const SERIALIZD_BASE = "https://www.serializd.com";
const API_BASE = "https://serializd.onrender.com/api/user";

type Show = {
  id: number;
  title: string;
  imageUrl?: string;
  year?: string;
  link: string;
  rating?: number;
};

type SerializdItem = {
  showId?: number;
  showName?: string;
  bannerImage?: string;
  showBannerImage?: string;
  premierDate?: string;
  showPremiereDate?: string;
  rating?: number | null;
};

async function getJson(url: string) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "X-Requested-With": "serializd_vercel",
      Referer: `${SERIALIZD_BASE}/`,
      "User-Agent": "Mozilla/5.0",
    },
    next: { revalidate: 3600 },
  });
  if (!response.ok) throw new Error(`Serializd returned ${response.status}`);
  return response.json();
}

function toShow(item: SerializdItem, ratings: Map<number, number>): Show | null {
  if (!item.showId || !item.showName) return null;
  const poster = item.bannerImage ?? item.showBannerImage;
  const date = item.premierDate ?? item.showPremiereDate;
  const slug = item.showName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return {
    id: item.showId,
    title: item.showName,
    imageUrl: poster?.startsWith("/")
      ? `https://image.tmdb.org/t/p/w185${poster}`
      : undefined,
    year: date?.slice(0, 4),
    link: `${SERIALIZD_BASE}/show/${slug}-${item.showId}`,
    rating: ratings.get(item.showId),
  };
}

export async function GET() {
  const username = process.env.SERIALIZD_USERNAME ?? "baguirre";
  const profileUrl = `${SERIALIZD_BASE}/user/${username}`;
  const watchedUrl = `${profileUrl}/shows`;
  const reviewsUrl = `${profileUrl}/reviews`;

  try {
    let items: SerializdItem[];
    let showWatchedCount: number | null = null;
    let source: "watched" | "diary" = "watched";

    try {
      const watched = await getJson(
        `${API_BASE}/${encodeURIComponent(username)}/watchedpage_v2/1?sort_by=date_added_desc`,
      );
      if (!Array.isArray(watched.items)) throw new Error("Invalid watched response");
      items = watched.items;
      showWatchedCount = watched.numberOfShows ?? null;
    } catch {
      const diary = await getJson(`${API_BASE}/${encodeURIComponent(username)}/diary`);
      if (!Array.isArray(diary.reviews)) throw new Error("Invalid diary response");
      items = diary.reviews;
      source = "diary";
    }

    // The watched endpoint has no personal ratings. The diary includes them;
    // use each show's most recent rated entry, skipping unrated logs.
    const ratings = new Map<number, number>();
    try {
      const diary = source === "diary"
        ? { reviews: items }
        : await getJson(`${API_BASE}/${encodeURIComponent(username)}/diary`);
      if (Array.isArray(diary.reviews)) {
        for (const entry of diary.reviews as SerializdItem[]) {
          if (entry.showId && typeof entry.rating === "number" &&
              entry.rating >= 1 && entry.rating <= 10 && !ratings.has(entry.showId)) {
            ratings.set(entry.showId, entry.rating);
          }
        }
      }
    } catch (error) {
      console.error("Error fetching Serializd ratings:", error);
    }

    const seen = new Set<number>();
    const shows = items
      .map((item) => toShow(item, ratings))
      .filter((show): show is Show => {
        if (!show || seen.has(show.id)) return false;
        seen.add(show.id);
        return true;
      })
      .slice(0, 20);

    return NextResponse.json(
      { profileUrl, watchedUrl, reviewsUrl, username, showWatchedCount, shows, source },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=300" } },
    );
  } catch (error) {
    console.error("Error fetching Serializd:", error);
    return NextResponse.json(
      { profileUrl, watchedUrl, reviewsUrl, username, showWatchedCount: null, shows: [], source: null },
      { status: 502 },
    );
  }
}

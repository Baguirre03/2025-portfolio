import { NextResponse } from "next/server";

interface GoodreadsBook {
  title: string;
  author: string;
  link: string;
  imageUrl?: string;
}

export async function GET() {
  try {
    const goodreadsUserId = process.env.GOODREADS_USER_ID;
    const goodreadsUsername = process.env.GOODREADS_USERNAME;

    if (!goodreadsUserId || !goodreadsUsername) {
      return NextResponse.json(
        { error: "Goodreads credentials not configured" },
        { status: 500 },
      );
    }

    const rssUrl = `https://www.goodreads.com/review/list_rss/${goodreadsUserId}-${goodreadsUsername}?shelf=currently-reading`;

    const response = await fetch(rssUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0",
      },
      next: { revalidate: 3600 },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch Goodreads RSS: ${response.statusText}`);
    }

    const xmlText = await response.text();
    const books = parseGoodreadsRSS(xmlText);

    return NextResponse.json(
      { books },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=300",
        },
      },
    );
  } catch (error) {
    console.error("Error fetching Goodreads data:", error);
    return NextResponse.json(
      { error: "Failed to load Goodreads data", books: [] },
      { status: 500 },
    );
  }
}

function parseGoodreadsRSS(xmlText: string): GoodreadsBook[] {
  const books: GoodreadsBook[] = [];
  console.log(xmlText, "xmlText");
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;

  while ((match = itemRegex.exec(xmlText)) !== null) {
    const itemContent = match[1];

    const titleMatch = itemContent.match(
      /<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/,
    );
    const linkMatch = itemContent.match(
      /<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/,
    );
    const authorMatch = itemContent.match(
      /<author_name>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/author_name>/,
    );
    const imageMatch = itemContent.match(
      /<book_large_image_url>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/book_large_image_url>/,
    );

    if (titleMatch && linkMatch) {
      const fullTitle = titleMatch[1].trim();
      const titleParts = fullTitle.split(" by ");
      const title = titleParts[0] || fullTitle;
      const author = authorMatch
        ? authorMatch[1].trim()
        : titleParts[1]?.trim() || "Unknown Author";

      books.push({
        title: title.trim(),
        author: author.trim(),
        link: linkMatch[1].trim(),
        imageUrl: imageMatch ? imageMatch[1].trim() : undefined,
      });
    }
  }

  return books;
}

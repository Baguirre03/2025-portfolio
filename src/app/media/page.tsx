"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BookOpen, Film, Tv, ExternalLink } from "lucide-react";

type Book = {
  title: string;
  author: string;
  link: string;
  imageUrl?: string;
  readAt?: string;
};

type Movie = {
  title: string;
  year?: string;
  link: string;
  watchedDate?: string;
  rating?: string;
  imageUrl?: string;
  review?: string;
};

type SerializdProfile = {
  profileUrl: string;
  watchedUrl: string;
  reviewsUrl: string;
  username: string;
  showWatchedCount: number | null;
  source: "watched" | "diary" | null;
  shows: { id: number; title: string; year?: string; imageUrl?: string; link: string; rating?: number }[];
} | null;

const GOODREADS_PROFILE =
  "https://www.goodreads.com/user/show/189030126-benjamin-aguirre";
const LETTERBOXD_PROFILE = "https://letterboxd.com/baguirre3/";

function movieRatingValue(rating?: string): number {
  if (!rating) return -1;
  return (rating.match(/★/g)?.length ?? 0) + (rating.includes("½") ? 0.5 : 0);
}

export default function MediaPage() {
  const [activeTab, setActiveTab] = useState<"books" | "movies" | "shows">(
    "movies",
  );
  const [books, setBooks] = useState<Book[]>([]);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [serializd, setSerializd] = useState<SerializdProfile>(null);
  const [booksLoading, setBooksLoading] = useState(true);
  const [moviesLoading, setMoviesLoading] = useState(true);
  const [serializdLoading, setSerializdLoading] = useState(true);
  const [sortBy, setSortBy] = useState<"latest" | "rating">("latest");

  const sortedMovies = sortBy === "rating"
    ? [...movies].sort((a, b) => movieRatingValue(b.rating) - movieRatingValue(a.rating))
    : movies;
  const sortedShows = sortBy === "rating"
    ? [...(serializd?.shows ?? [])].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1))
    : serializd?.shows ?? [];
  const sortControl = (
    <div
      role="group"
      aria-label="Sort by"
      className="inline-flex shrink-0 items-center rounded-full border border-border p-0.5"
    >
      {(["latest", "rating"] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={sortBy === option}
          onClick={() => setSortBy(option)}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            sortBy === option
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {option === "latest" ? "Latest" : "Rating"}
        </button>
      ))}
    </div>
  );

  const fetchBooks = useCallback(() => {
    setBooksLoading(true);
    fetch("/api/goodreads")
      .then((r) => r.json())
      .then((data) => setBooks(data.books ?? []))
      .catch(() => setBooks([]))
      .finally(() => setBooksLoading(false));
  }, []);

  const fetchMovies = useCallback(() => {
    setMoviesLoading(true);
    fetch("/api/letterboxd")
      .then((r) => r.json())
      .then((data) => setMovies(data.movies ?? []))
      .catch(() => setMovies([]))
      .finally(() => setMoviesLoading(false));
  }, []);

  const fetchSerializd = useCallback(() => {
    setSerializdLoading(true);
    fetch("/api/serializd")
      .then((r) => r.json())
      .then((data) => {
        if (data.profileUrl) setSerializd(data);
        else setSerializd(null);
      })
      .catch(() => setSerializd(null))
      .finally(() => setSerializdLoading(false));
  }, []);

  useEffect(() => {
    fetchBooks();
    fetchMovies();
    fetchSerializd();
  }, [fetchBooks, fetchMovies, fetchSerializd]);

  return (
    <div className="mx-auto max-w-2xl px-6 pt-5 pb-16">
      <h1 className="text-3xl font-medium tracking-tight text-foreground mb-1">
        Media
      </h1>
      <p className="text-muted-foreground text-base mb-8">
        Books I&apos;ve read, movies and shows I&apos;ve watched.
      </p>

      <div className="flex gap-4 border-b border-border mb-6">
        <button
          type="button"
          onClick={() => setActiveTab("movies")}
          className={`pb-2 px-1 text-base font-medium transition-colors flex items-center gap-2 ${
            activeTab === "movies"
              ? "text-foreground border-b-2 border-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Film className="w-4 h-4" />
          Movies
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("shows")}
          className={`pb-2 px-1 text-base font-medium transition-colors flex items-center gap-2 ${
            activeTab === "shows"
              ? "text-foreground border-b-2 border-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Tv className="w-4 h-4" />
          TV Shows
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("books")}
          className={`pb-2 px-1 text-base font-medium transition-colors flex items-center gap-2 ${
            activeTab === "books"
              ? "text-foreground border-b-2 border-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <BookOpen className="w-4 h-4" />
          Books
        </button>
      </div>

      {activeTab === "books" &&
        (() => {
          const currentlyReading = books.filter((b) => !b.readAt);
          const finished = books.filter((b) => b.readAt);
          return (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                from{" "}
                <Link
                  href={GOODREADS_PROFILE}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline inline-flex items-center gap-1"
                >
                  Goodreads <ExternalLink className="w-3 h-3" />
                </Link>
              </p>
              {booksLoading ? (
                <p className="text-muted-foreground">Loading books…</p>
              ) : books.length > 0 ? (
                <>
                  {currentlyReading.length > 0 && (
                    <div className="mb-6">
                      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                        Currently Reading
                      </h2>
                      <ul className="space-y-3">
                        {currentlyReading.map((book, index) => (
                          <li
                            key={`reading-${book.link}-${index}`}
                            className="group border-b border-border pb-3"
                          >
                            <Link
                              href={book.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block"
                            >
                              <div className="flex items-start gap-3">
                                {book.imageUrl && (
                                  <Image
                                    src={book.imageUrl}
                                    alt={book.title}
                                    width={48}
                                    height={72}
                                    className="rounded shrink-0"
                                  />
                                )}
                                <div className="flex-1 min-w-0">
                                  <h3 className="text-lg font-medium text-foreground group-hover:text-primary transition-colors">
                                    {book.title}
                                  </h3>
                                  <p className="text-muted-foreground text-sm mt-1">
                                    by {book.author}
                                  </p>
                                </div>
                              </div>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {finished.length > 0 && (
                    <div>
                      {currentlyReading.length > 0 && (
                        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                          Finished
                        </h2>
                      )}
                      <ul className="space-y-3">
                        {finished.map((book, index) => (
                          <li
                            key={`${book.link}-${index}`}
                            className="group border-b border-border pb-3"
                          >
                            <Link
                              href={book.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block"
                            >
                              <div className="flex items-start gap-3">
                                {book.imageUrl && (
                                  <Image
                                    src={book.imageUrl}
                                    alt={book.title}
                                    width={48}
                                    height={72}
                                    className="rounded shrink-0"
                                  />
                                )}
                                <div className="flex-1 min-w-0">
                                  <h3 className="text-lg font-medium text-foreground group-hover:text-primary transition-colors">
                                    {book.title}
                                  </h3>
                                  <p className="text-muted-foreground text-sm mt-1">
                                    by {book.author}
                                  </p>
                                  {book.readAt && (
                                    <p className="text-muted-foreground text-sm mt-1">
                                      Finished{" "}
                                      {new Date(book.readAt).toLocaleDateString(
                                        "en-US",
                                        {
                                          year: "numeric",
                                          month: "short",
                                          day: "numeric",
                                        },
                                      )}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-muted-foreground">No books found.</p>
              )}
            </div>
          );
        })()}

      {activeTab === "movies" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-sm text-muted-foreground">
              from{" "}
              <Link
                href={LETTERBOXD_PROFILE}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline inline-flex items-center gap-1"
              >
                Letterboxd <ExternalLink className="w-3 h-3" />
              </Link>
            </p>
            {sortControl}
          </div>
          {moviesLoading ? (
            <p className="text-muted-foreground">Loading movies…</p>
          ) : movies.length > 0 ? (
            <ul className="space-y-3">
              {sortedMovies.map((movie, index) => (
                <li
                  key={`${movie.link}-${index}`}
                  className="group border-b border-border pb-3"
                >
                  <Link
                    href={movie.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block"
                  >
                    <div className="flex items-start gap-3">
                      {movie.imageUrl && (
                        <Image
                          src={movie.imageUrl}
                          alt={movie.title}
                          width={48}
                          height={72}
                          className="rounded shrink-0"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-lg font-medium text-foreground group-hover:text-primary transition-colors">
                            {movie.title}
                          </h3>
                          {movie.year && (
                            <span className="text-muted-foreground text-sm">
                              ({movie.year})
                            </span>
                          )}
                          {movie.rating && (
                            <span className="text-primary text-sm">
                              {movie.rating}
                            </span>
                          )}
                        </div>
                        {movie.watchedDate && (
                          <p className="text-muted-foreground text-sm mt-1">
                            Watched {movie.watchedDate}
                          </p>
                        )}
                        {movie.review && (
                          <p className="text-foreground/80 text-sm mt-2 whitespace-pre-line">
                            {movie.review}
                          </p>
                        )}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">No movies found.</p>
          )}
        </div>
      )}

      {activeTab === "shows" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-sm text-muted-foreground">
              from{" "}
              <Link
                href={
                  serializd?.reviewsUrl ??
                  "https://www.serializd.com/user/baguirre/reviews"
                }
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline inline-flex items-center gap-1"
              >
                Serializd <ExternalLink className="w-3 h-3" />
              </Link>
            </p>
            {sortControl}
          </div>
          {serializdLoading ? (
            <p className="text-muted-foreground">Loading shows…</p>
          ) : serializd?.shows?.length ? (
            <>
              {serializd.source === "diary" && (
                <p className="text-sm text-muted-foreground">Recently logged shows</p>
              )}
              <ul className="space-y-3">
                {sortedShows.map((show) => (
                  <li key={show.id} className="group border-b border-border pb-3">
                    <Link href={show.link} target="_blank" rel="noopener noreferrer" className="flex items-start gap-3">
                      {show.imageUrl && (
                        <Image src={show.imageUrl} alt={show.title} width={48} height={72} className="rounded shrink-0" />
                      )}
                      <div className="min-w-0">
                        <h3 className="text-lg font-medium text-foreground group-hover:text-primary transition-colors">
                          {show.title}
                        </h3>
                        {show.year && <p className="text-sm text-muted-foreground">{show.year}</p>}
                        {show.rating && <p className="text-sm text-primary">Latest rating: {show.rating}/10</p>}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href={serializd.watchedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                All watched shows <ExternalLink className="w-3 h-3" />
              </Link>
            </>
          ) : (
            <p className="text-muted-foreground">
              Shows are unavailable right now. {" "}
              <Link
                href={serializd?.watchedUrl ?? "https://www.serializd.com/user/baguirre/shows"}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                View them on Serializd
              </Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

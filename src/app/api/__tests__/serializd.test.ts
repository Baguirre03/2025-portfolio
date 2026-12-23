import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "../serializd/route";

describe("GET /api/serializd", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    delete process.env.SERIALIZD_USERNAME;
  });

  it("returns watched shows from the watched endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        items: [{ showId: 123, showName: "Example", bannerImage: "/poster.jpg", premierDate: "2024-01-01" }],
        numberOfShows: 42,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.source).toBe("watched");
    expect(data.showWatchedCount).toBe(42);
    expect(data.shows[0]).toMatchObject({
      title: "Example",
      imageUrl: "https://image.tmdb.org/t/p/w185/poster.jpg",
      link: "https://www.serializd.com/show/Example-123",
      year: "2024",
    });
    expect(fetchMock.mock.calls[0][0]).toContain("watchedpage_v2");
  });

  it("adds the most recent personal rating from diary entries", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({
        items: [{ showId: 123, showName: "Example" }], numberOfShows: 1,
      }) })
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({
        reviews: [
          { showId: 123, showName: "Example", rating: 8 },
          { showId: 123, showName: "Example", rating: 6 },
        ],
      }) });
    vi.stubGlobal("fetch", fetchMock);

    const data = await (await GET()).json();

    expect(data.shows[0].rating).toBe(8);
    expect(fetchMock.mock.calls[1][0]).toContain("/baguirre/diary");
  });

  it("falls back to unique recent diary shows when the watched endpoint fails", async () => {
    process.env.SERIALIZD_USERNAME = "customuser";
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({
        reviews: [
          { showId: 7, showName: "One", showBannerImage: "/one.jpg" },
          { showId: 7, showName: "One", showBannerImage: "/one.jpg" },
          { showId: 8, showName: "Two" },
        ],
      }) });
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.username).toBe("customuser");
    expect(data.source).toBe("diary");
    expect(data.shows).toHaveLength(2);
    expect(fetchMock.mock.calls[1][0]).toContain("/customuser/diary");
  });

  it("returns profile links and no shows when both sources fail", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403 }));

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(502);
    expect(data.shows).toEqual([]);
    expect(data.watchedUrl).toContain("/baguirre/shows");
  });
});

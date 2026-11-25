import { auraMusicService } from "./auraMusicService.ts";

export const SPOTIFY_CDN_THUMBNAIL_MAP: Record<string, string> = {};
export const KNOWN_SPOTIFY_IDS: Record<string, { id: string; type: string }> = {};

const thumbnailCache = new Map<string, string>();
const inflightThumbnails = new Map<string, Promise<string | null>>();

export async function extractSpotifyThumbnail(
  id: string,
  query: string,
  type = "artist"
): Promise<string | null> {
  const cleanQuery = (query || id || "").trim();
  if (!cleanQuery) return null;

  const cacheKey = `${type}::${(id || "").toLowerCase()}::${cleanQuery.toLowerCase()}`;
  if (thumbnailCache.has(cacheKey)) {
    return thumbnailCache.get(cacheKey) || null;
  }

  const inflight = inflightThumbnails.get(cacheKey);
  if (inflight) return inflight;

  const promise = (async (): Promise<string | null> => {
    try {
      if (type === "artist") {
        const artistData = await auraMusicService.getArtist(id || cleanQuery);
        if (artistData?.image && artistData.image.startsWith("http")) {
          thumbnailCache.set(cacheKey, artistData.image);
          return artistData.image;
        }
      }
      const searchRes = await auraMusicService.search(cleanQuery, 3);
      const firstSong = searchRes.songs?.[0];
      const firstArtist = searchRes.artists?.[0];
      const url =
        (type === "artist" ? firstArtist?.image : null) ||
        firstSong?.images?.large ||
        firstSong?.images?.medium ||
        firstArtist?.image ||
        null;
      if (url && typeof url === "string" && url.startsWith("http")) {
        thumbnailCache.set(cacheKey, url);
        return url;
      }
    } catch {}
    return null;
  })().finally(() => {
    inflightThumbnails.delete(cacheKey);
  });

  inflightThumbnails.set(cacheKey, promise);
  return promise;
}

export async function resolveMissingSpotifyThumbnails(
  items: any[],
  type = "artist"
): Promise<any[]> {
  if (!Array.isArray(items) || items.length === 0) return items;
  await Promise.all(
    items.slice(0, 12).map(async (item) => {
      if (!item) return;
      const existing =
        item.image || item.images?.large || item.images?.medium || item.coverImage || "";
      if (
        existing &&
        existing.startsWith("http") &&
        !existing.includes("unsplash.com") &&
        !existing.includes("placeholder") &&
        !existing.includes("d41d8cd98f00b204e9800998ecf8427e")
      ) {
        return;
      }
      const query = item.name || `${item.title || ""} ${item.artist || ""}`.trim();
      if (!query) return;
      const resolved = await extractSpotifyThumbnail(item.id || query, query, type);
      if (resolved) {
        item.image = resolved;
        if (item.images && typeof item.images === "object") {
          item.images.small = item.images.small || resolved;
          item.images.medium = resolved;
          item.images.large = resolved;
        }
      }
    })
  );
  return items;
}

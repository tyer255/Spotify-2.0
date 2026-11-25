const AURA_API_BASE = "/api/v1";

export const ARTIST_PORTRAIT_CATALOG: Record<string, string> = {
  "pritam": "https://c.saavncdn.com/artists/Pritam_Chakraborty-20170711073326_500x500.jpg",
  "arijit singh": "https://c.saavncdn.com/artists/Arijit_Singh_002_20230323062147_500x500.jpg",
  "shreya ghoshal": "https://c.saavncdn.com/artists/Shreya_Ghoshal_006_20240318080459_500x500.jpg",
  "diljit dosanjh": "https://c.saavncdn.com/artists/Diljit_Dosanjh_005_20231025073054_500x500.jpg",
  "karan aujla": "https://c.saavncdn.com/artists/Karan_Aujla_002_20240229064631_500x500.jpg",
  "yo yo honey singh": "https://c.saavncdn.com/artists/Yo_Yo_Honey_Singh_002_20221216102650_500x500.jpg",
  "honey singh": "https://c.saavncdn.com/artists/Yo_Yo_Honey_Singh_002_20221216102650_500x500.jpg",
  "badshah": "https://c.saavncdn.com/artists/Badshah_005_20230608084021_500x500.jpg",
  "atif aslam": "https://c.saavncdn.com/artists/Atif_Aslam_500x500.jpg",
  "a.r. rahman": "https://c.saavncdn.com/artists/AR_Rahman_002_20210120084455_500x500.jpg",
  "ar rahman": "https://c.saavncdn.com/artists/AR_Rahman_002_20210120084455_500x500.jpg",
  "sonu nigam": "https://c.saavncdn.com/artists/Sonu_Nigam_500x500.jpg",
  "vishal mishra": "https://c.saavncdn.com/artists/Vishal_Mishra_004_20230804115745_500x500.jpg",
  "jubin nautiyal": "https://c.saavncdn.com/artists/Jubin_Nautiyal_002_20180507091834_500x500.jpg",
  "anuv jain": "https://i.scdn.co/image/ab6761610000e5eba837a6cb82dd949d5e1f9b53",
  "the weeknd": "https://c.saavncdn.com/artists/The_Weeknd_500x500.jpg"
};

const runtimeArtistImageCache = new Map<string, string>();
const activeFetchPromises = new Map<string, Promise<string>>();

export function getArtistPortrait(nameOrId?: string): string {
  if (!nameOrId || typeof nameOrId !== "string") return "";
  const clean = nameOrId.toLowerCase().trim().replace(/^artist-/, "");
  const slug = clean.replace(/[^a-z0-9]+/g, " ").trim();
  if (runtimeArtistImageCache.has(clean)) return runtimeArtistImageCache.get(clean) || "";
  if (runtimeArtistImageCache.has(slug)) return runtimeArtistImageCache.get(slug) || "";
  if (ARTIST_PORTRAIT_CATALOG[clean]) return ARTIST_PORTRAIT_CATALOG[clean];
  if (ARTIST_PORTRAIT_CATALOG[slug]) return ARTIST_PORTRAIT_CATALOG[slug];
  for (const [key, url] of Object.entries(ARTIST_PORTRAIT_CATALOG)) {
    if (key === slug || (slug.length > 4 && (slug.startsWith(key) || key.startsWith(slug)))) {
      return url;
    }
  }
  return "";
}

export function cacheArtistPortrait(nameOrId?: string, url?: string): void {
  if (!nameOrId || !url || !url.startsWith("http")) return;
  const clean = nameOrId.toLowerCase().trim().replace(/^artist-/, "");
  const slug = clean.replace(/[^a-z0-9]+/g, " ").trim();
  runtimeArtistImageCache.set(clean, url);
  runtimeArtistImageCache.set(slug, url);
}

export async function fetchArtistPortraitLive(name?: string, id?: string): Promise<string> {
  if (!name || typeof name !== "string") return "";
  const clean = name.toLowerCase().trim().replace(/^artist-/, "");
  const slug = (id || clean).replace(/[^a-z0-9]+/gi, " ").trim();
  const cached = getArtistPortrait(slug) || getArtistPortrait(clean);
  if (cached) return cached;
  if (activeFetchPromises.has(slug)) {
    return activeFetchPromises.get(slug)!;
  }

  const p = (async () => {
    try {
      const auraSlug = clean.replace(/[^a-z0-9]+/g, "-");
      const auraId = id && id.startsWith("art-") ? id : `art-${auraSlug}`;
      const res = await fetch(`${AURA_API_BASE}/artist/${encodeURIComponent(auraId)}`);
      if (res.ok) {
        const json = await res.json();
        const url = json?.data?.thumbnail?.url;
        if (url && typeof url === "string" && url.startsWith("http")) {
          cacheArtistPortrait(clean, url);
          cacheArtistPortrait(slug, url);
          return url;
        }
      }
      const fallbackRes = await fetch(
        `/api/artist-image?name=${encodeURIComponent(name)}${id ? `&id=${encodeURIComponent(id)}` : ""}`
      );
      if (fallbackRes.ok) {
        const data = await fallbackRes.json();
        if (data?.imageUrl && data.imageUrl.startsWith("http")) {
          cacheArtistPortrait(clean, data.imageUrl);
          cacheArtistPortrait(slug, data.imageUrl);
          return data.imageUrl;
        }
      }
    } catch {} finally {
      activeFetchPromises.delete(slug);
    }
    return "";
  })();

  activeFetchPromises.set(slug, p);
  return p;
}

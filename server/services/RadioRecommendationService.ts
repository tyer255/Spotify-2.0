import { auraMusicService, extractVideoId } from "./auraMusicService.ts";

class RadioRecommendationService {
  static async generateRadio(seedType: string, seedId: string, seedTitle?: string) {
    try {
      let targetTrackId = seedType === "song" ? extractVideoId(seedId) : null;
      let queryContext = seedTitle || "";

      if (!targetTrackId && seedType === "artist") {
        const artist = await auraMusicService.getArtist(seedId).catch(() => null);
        if (artist?.topTracks?.[0]) {
          targetTrackId = extractVideoId(artist.topTracks[0].id);
          queryContext = artist.name || queryContext;
        }
      } else if (!targetTrackId && seedType === "album") {
        const album = await auraMusicService.getAlbum(seedId).catch(() => null);
        if (album?.tracks?.[0]) {
          targetTrackId = extractVideoId(album.tracks[0].id);
          queryContext = `${album.title} ${album.artist || ""}`.trim();
        }
      }

      const auraRadioTracks = await auraMusicService.getRelatedAndRecommendations(
        targetTrackId || seedId,
        queryContext || "Trending Hits",
        25
      );

      if (auraRadioTracks && auraRadioTracks.length > 0) {
        return auraRadioTracks;
      }
    } catch (err) {
      console.warn("[Radio Service] Aura API v1 error:", err);
    }

    return [];
  }
}

export { RadioRecommendationService };

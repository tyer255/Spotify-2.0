export interface ShareRecord {
  shareId: string;
  type: 'podcast' | 'playlist' | 'track' | 'lyrics';
  targetId: string;
  title: string;
  subtitle?: string;
  artist?: string;
  showTitle?: string;
  artwork?: string;
  description?: string;
  durationSec?: number;
  tracks?: Array<{ id: string; title: string; artist: string; image?: string }>;
  isCollaborative?: boolean;
  generatedAt: number;
  customImageBase64?: string;
}

const sharesDB = new Map<string, ShareRecord>();
const targetIndex = new Map<string, string>(); // `${type}:${targetId}` -> shareId
const MAX_SHARES = 10000;

export class ShareService {
  static createShare(data: Omit<ShareRecord, 'shareId' | 'generatedAt'> & { songId?: string }): ShareRecord {
    const targetId = data.targetId || data.songId || Math.random().toString(36).substring(2, 9);
    const indexKey = `${data.type}:${targetId}`;

    // If an existing share exists with same type & targetId, update it
    const existingShareId = targetIndex.get(indexKey);
    const shareId = existingShareId || (Math.random().toString(36).substring(2, 10) + Date.now().toString(36).substring(4));

    const record: ShareRecord = {
      ...data,
      targetId,
      shareId,
      generatedAt: Date.now()
    };

    if (sharesDB.size >= MAX_SHARES) {
      const firstKey = sharesDB.keys().next().value;
      if (firstKey) {
        const oldRec = sharesDB.get(firstKey);
        if (oldRec) {
          targetIndex.delete(`${oldRec.type}:${oldRec.targetId}`);
        }
        sharesDB.delete(firstKey);
      }
    }

    sharesDB.set(shareId, record);
    targetIndex.set(indexKey, shareId);
    return record;
  }

  static getShare(shareId: string): ShareRecord | null {
    return sharesDB.get(shareId) || null;
  }

  static findShareByTarget(type: string, targetId: string): ShareRecord | null {
    const shareId = targetIndex.get(`${type}:${targetId}`);
    if (shareId) {
      return sharesDB.get(shareId) || null;
    }
    return null;
  }
}

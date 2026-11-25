const adminAuth = {
  async verifyIdToken(idToken: string): Promise<{ uid: string; email?: string; [key: string]: any }> {
    if (!idToken || typeof idToken !== "string") {
      throw new Error("Invalid ID token");
    }
    const parts = idToken.split(".");
    if (parts.length !== 3) {
      throw new Error("Malformed JWT token");
    }
    const payloadJson = Buffer.from(parts[1], "base64url").toString("utf-8");
    const payload = JSON.parse(payloadJson);
    if (payload.exp && typeof payload.exp === "number" && payload.exp * 1000 < Date.now()) {
      throw new Error("Token expired");
    }
    const uid = payload.user_id || payload.sub || payload.uid;
    if (!uid) {
      throw new Error("Missing uid in token");
    }
    return { ...payload, uid };
  }
};

const adminDb: any = null;

export { adminAuth, adminDb };


export interface DubLanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export const DUB_LANGUAGES: DubLanguageOption[] = [
  { code: "original", label: "Original", nativeLabel: "Original" },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी" },
  { code: "en", label: "English", nativeLabel: "English" },
  { code: "kn", label: "Kannada", nativeLabel: "ಕನ್ನಡ" },
  { code: "ml", label: "Malayalam", nativeLabel: "മലയാളം" },
  { code: "ta", label: "Tamil", nativeLabel: "தமிழ்" },
  { code: "te", label: "Telugu", nativeLabel: "తెలుగు" },
  { code: "mr", label: "Marathi", nativeLabel: "मराठी" },
  { code: "bn", label: "Bengali", nativeLabel: "বাংলা" },
  { code: "es", label: "Spanish", nativeLabel: "Español" },
  { code: "fr", label: "French", nativeLabel: "Français" },
  { code: "de", label: "German", nativeLabel: "Deutsch" },
  { code: "pt", label: "Portuguese", nativeLabel: "Português" },
  { code: "ar", label: "Arabic", nativeLabel: "العربية" },
];

export const DUB_LANG_STORAGE_KEY = "hpx_preferred_dub_lang_v1";
export const DUB_LANG_CHANGE_EVENT = "spotiz:dub-lang-change";
export const DUB_BAR_OPEN_EVENT = "spotiz:open-dub-bar";
export const DUB_MEDIA_STARTED_EVENT = "spotiz:media-playback-started";
export const DUB_SWITCH_STATUS_EVENT = "spotiz:dub-switch-status";

const VALID_CODES = new Set(DUB_LANGUAGES.map((l) => l.code));

export function normalizeDubLangCode(raw?: string | null): string {
  const cleaned = String(raw || "original").trim().toLowerCase();
  return VALID_CODES.has(cleaned) ? cleaned : "original";
}

export function getDubLanguageMeta(code?: string | null): DubLanguageOption {
  const normalized = normalizeDubLangCode(code);
  return DUB_LANGUAGES.find((l) => l.code === normalized) || DUB_LANGUAGES[0];
}

export function getPreferredDubLang(): string {
  if (typeof window === "undefined") return "original";
  try {
    return normalizeDubLangCode(window.localStorage.getItem(DUB_LANG_STORAGE_KEY));
  } catch {
    return "original";
  }
}

export function setPreferredDubLang(
  lang: string,
  options?: { triggerPlaybackSwitch?: boolean }
): string {
  const normalized = normalizeDubLangCode(lang);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(DUB_LANG_STORAGE_KEY, normalized);
    } catch {}
    window.dispatchEvent(
      new CustomEvent(DUB_LANG_CHANGE_EVENT, {
        detail: {
          lang: normalized,
          triggerPlaybackSwitch: options?.triggerPlaybackSwitch !== false,
        },
      })
    );
  }
  return normalized;
}

export interface OpenDubBarOptions {
  autoHideMs?: number;
  title?: string;
  subtitle?: string;
  mediaType?: "audiobook" | "podcast" | "general";
  manual?: boolean;
}

export function openDubLanguageBar(options?: OpenDubBarOptions): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(DUB_BAR_OPEN_EVENT, {
      detail: {
        autoHideMs: options?.autoHideMs ?? (options?.manual ? 8000 : 4000),
        title: options?.title || "",
        subtitle: options?.subtitle || "",
        mediaType: options?.mediaType || "general",
        manual: Boolean(options?.manual),
      },
    })
  );
}

export interface DubbableMediaStartedPayload {
  id: string;
  title: string;
  subtitle?: string;
  mediaType: "audiobook" | "podcast";
  lang: string;
}

export function notifyDubbableMediaStarted(payload: DubbableMediaStartedPayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(DUB_MEDIA_STARTED_EVENT, {
      detail: {
        ...payload,
        lang: normalizeDubLangCode(payload.lang),
      },
    })
  );
}

export function notifyDubSwitchStatus(switching: boolean, message?: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(DUB_SWITCH_STATUS_EVENT, {
      detail: { switching, message: message || "" },
    })
  );
}

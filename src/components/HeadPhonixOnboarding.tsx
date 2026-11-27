import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  OnboardingArtist,
  fetchInitialDiscoveryArtists,
  searchRealArtists,
  preparePersonalizedHome,
  finalizeOnboardingProfile,
} from "../utils/onboardingPersonalizer";
import "../styles/onboarding-welcome.css";

interface HeadPhonixOnboardingProps {
  onComplete: () => void;
}

type OnboardingView = "entry" | "welcome" | "artists" | "loading";

const MIN_REQUIRED_ARTISTS = 3;

const ROTATING_MESSAGES = [
  "Getting to know your music taste...",
  "Finding your favorite artists...",
  "Discovering songs you'll love...",
  "Personalizing your music experience...",
  "Designing your HeadPhonix Home...",
];

function getInitials(name: string): string {
  const parts = name
    .replace(/^The\s+/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "HP";
  if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

const AnimatedPillButton: React.FC<{
  label: string;
  generatingLabel: string;
  disabled: boolean;
  generating: boolean;
  onClick: () => void;
  id?: string;
}> = ({ label, generatingLabel, disabled, generating, onClick, id }) => {
  return (
    <button
      id={id}
      type="button"
      className="hpx-btn"
      disabled={disabled}
      data-generating={generating ? "true" : undefined}
      onClick={onClick}
    >
      <div className="hpx-btn-txt-wrapper">
        <div className="hpx-btn-txt-1" aria-hidden={generating}>
          {Array.from(label).map((ch, idx) => (
            <span key={`l1-${idx}`} className="hpx-btn-letter">
              {ch === " " ? "\u00A0" : ch}
            </span>
          ))}
        </div>
        <div className="hpx-btn-txt-2" aria-hidden={!generating}>
          {Array.from(generatingLabel).map((ch, idx) => (
            <span key={`l2-${idx}`} className="hpx-btn-letter">
              {ch === " " ? "\u00A0" : ch}
            </span>
          ))}
        </div>
      </div>
    </button>
  );
};

const ArtistAvatarTile: React.FC<{
  artist: OnboardingArtist;
  selected: boolean;
  priority?: boolean;
  onToggle: (artist: OnboardingArtist) => void;
}> = React.memo(({ artist, selected, priority = false, onToggle }) => {
  const [imgSrc, setImgSrc] = useState(artist.image || "");
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const triedProxyRef = useRef(false);

  useEffect(() => {
    setImgSrc(artist.image || "");
    setImgLoaded(false);
    setImgFailed(false);
    triedProxyRef.current = false;
  }, [artist.image]);

  const handleImgError = () => {
    if (!triedProxyRef.current && artist.image && artist.image.startsWith("http")) {
      triedProxyRef.current = true;
      setImgSrc(`/api/image-proxy?url=${encodeURIComponent(artist.image)}`);
      return;
    }
    setImgFailed(true);
  };

  const showImg = Boolean(imgSrc) && !imgFailed;

  return (
    <button
      type="button"
      className="hpx-tile"
      aria-pressed={selected}
      onClick={() => onToggle(artist)}
    >
      <span className="hpx-av">
        <span className="hpx-av-img-wrap">
          <span className="hpx-av-initials">{getInitials(artist.name)}</span>
          {showImg && (
            <img
              src={imgSrc}
              alt={artist.name}
              className={`hpx-av-img ${imgLoaded ? "is-loaded" : ""}`}
              loading={priority ? "eager" : "lazy"}
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={() => setImgLoaded(true)}
              onError={handleImgError}
            />
          )}
        </span>
        <span className="hpx-tick" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
      </span>
      <span className="hpx-nm">{artist.name}</span>
    </button>
  );
});

export const HeadPhonixOnboarding: React.FC<HeadPhonixOnboardingProps> = ({
  onComplete,
}) => {
  const [view, setView] = useState<OnboardingView>("entry");
  const [isExiting, setIsExiting] = useState(false);

  // Step 1: Name entry state
  const [nameInput, setNameInput] = useState("");
  const [nameError, setNameError] = useState("");
  const [nameSubmitting, setNameSubmitting] = useState(false);

  // Step 2/3: Artists selection state
  const [initialArtists, setInitialArtists] = useState<OnboardingArtist[]>([]);
  const [searchResults, setSearchResults] = useState<OnboardingArtist[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [artistError, setArtistError] = useState<string | null>(null);
  const [selectedMap, setSelectedMap] = useState<Map<string, OnboardingArtist>>(
    () => new Map()
  );
  const [artistsSubmitting, setArtistsSubmitting] = useState(false);

  // Step 4: Loading / preparation state
  const [progressPercent, setProgressPercent] = useState(8);
  const [statusMessage, setStatusMessage] = useState(ROTATING_MESSAGES[0]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const timersRef = useRef<number[]>([]);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => clearTimeout(id));
      timersRef.current = [];
      if (searchAbortRef.current) searchAbortRef.current.abort();
    };
  }, []);

  // Scroll onboarding viewport cleanly to top when switching views (do NOT auto-focus search on mobile to avoid keyboard jump)
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTo({ top: 0, behavior: "auto" });
    }
    if (view === "entry") {
      scheduleTimer(() => nameInputRef.current?.focus({ preventScroll: true }), 140);
    }
  }, [view, scheduleTimer]);

  // Pre-fetch real discovery artists immediately on mount so the Artists step opens ready
  const loadInitialArtists = useCallback(async (forceRefresh = false) => {
    setIsLoadingInitial(true);
    setArtistError(null);
    try {
      const artists = await fetchInitialDiscoveryArtists(forceRefresh);
      if (artists.length > 0) {
        setInitialArtists(artists);
      } else {
        setArtistError("Could not load artists right now. Please try again.");
      }
    } catch {
      setArtistError("Could not load artists right now. Please try again.");
    } finally {
      setIsLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    void loadInitialArtists(false);
  }, [loadInitialArtists]);

  // Debounced real-time artist search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
        searchAbortRef.current = null;
      }
      setSearchResults([]);
      setIsSearching(false);
      setArtistError(null);
      return;
    }

    setIsSearching(true);
    setArtistError(null);

    const debounceId = window.setTimeout(async () => {
      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
      }
      const controller = new AbortController();
      searchAbortRef.current = controller;

      try {
        const { artists, error } = await searchRealArtists(trimmed, controller.signal);
        if (controller.signal.aborted) return;
        if (error) {
          setArtistError("Unable to search artists right now. Please retry.");
          setSearchResults([]);
        } else {
          setSearchResults(artists);
        }
      } catch {
        if (!controller.signal.aborted) {
          setArtistError("Unable to search artists right now. Please retry.");
          setSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 280);

    return () => {
      clearTimeout(debounceId);
    };
  }, [searchQuery]);

  // Step 1 submit handler
  const handleNameContinue = useCallback(() => {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setNameError("Please enter your name to continue.");
      nameInputRef.current?.focus();
      return;
    }
    if (nameSubmitting) return;

    setNameError("");
    setNameSubmitting(true);

    scheduleTimer(() => {
      setView("welcome");
      setNameSubmitting(false);

      // Show animated welcome interstitial then advance to artist selection
      scheduleTimer(() => {
        setView("artists");
      }, 2200);
    }, 900);
  }, [nameInput, nameSubmitting, scheduleTimer]);

  const handleToggleArtist = useCallback((artist: OnboardingArtist) => {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(10);
      }
    } catch {
      // ignore haptic failure
    }

    setSelectedMap((prev) => {
      const next = new Map(prev);
      const key = artist.name.trim().toLowerCase();
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.set(key, artist);
      }
      return next;
    });
  }, []);

  const selectedList = useMemo(
    () => Array.from(selectedMap.values()),
    [selectedMap]
  );

  // Keep grid order rock-solid (never shift/unshift tiles when user taps artists)
  const displayedArtists = useMemo(() => {
    if (searchQuery.trim()) {
      return searchResults;
    }
    return initialArtists;
  }, [searchQuery, searchResults, initialArtists]);

  // Step 3 -> Step 4: Real recommendation preparation
  const handleArtistsContinue = useCallback(() => {
    if (selectedList.length < MIN_REQUIRED_ARTISTS || artistsSubmitting) return;
    setArtistsSubmitting(true);

    scheduleTimer(() => {
      setView("loading");
      setArtistsSubmitting(false);
      setProgressPercent(10);
      setStatusMessage(ROTATING_MESSAGES[0]);

      const startedAt = Date.now();
      let msgIdx = 0;

      // Gently rotate friendly messages while real preparation runs
      const msgInterval = window.setInterval(() => {
        msgIdx = Math.min(msgIdx + 1, ROTATING_MESSAGES.length - 1);
        setStatusMessage(ROTATING_MESSAGES[msgIdx]);
      }, 1150);

      void (async () => {
        try {
          const cleanName = nameInput.trim();
          const bundle = await preparePersonalizedHome(
            cleanName,
            selectedList,
            (prog) => {
              setProgressPercent((prev) => Math.max(prev, prog.percent));
              if (prog.message) {
                setStatusMessage(prog.message);
              }
            }
          );

          // Ensure smooth visual cadence so user sees the preparation settle cleanly
          const elapsed = Date.now() - startedAt;
          const minDisplayMs = 2600;
          if (elapsed < minDisplayMs) {
            await new Promise((r) => setTimeout(r, minDisplayMs - elapsed));
          }

          clearInterval(msgInterval);
          setProgressPercent(100);
          setStatusMessage("Designing your HeadPhonix Home...");

          // Persist profile + mark versioned completion flag ONLY AFTER real preparation succeeds
          finalizeOnboardingProfile(cleanName, selectedList, bundle);

          scheduleTimer(() => {
            setIsExiting(true);
            scheduleTimer(() => {
              onComplete();
            }, 420);
          }, 420);
        } catch {
          clearInterval(msgInterval);
          // Graceful fallback: still save profile & complete onboarding cleanly without trapping user
          const cleanName = nameInput.trim();
          const fallbackBundle = {
            version: 1 as const,
            generatedAt: Date.now(),
            userName: cleanName,
            selectedArtists: selectedList,
            relatedArtists: [],
            startListening: [],
            recommendedForToday: [],
            becauseYouListenToArtist: selectedList[0] || null,
            becauseYouListenToTracks: [],
            personalizedAlbums: [],
            discoveryTrending: [],
            heroTracks: [],
          };
          setProgressPercent(100);
          finalizeOnboardingProfile(cleanName, selectedList, fallbackBundle);
          setIsExiting(true);
          scheduleTimer(() => {
            onComplete();
          }, 420);
        }
      })();
    }, 850);
  }, [selectedList, artistsSubmitting, nameInput, onComplete, scheduleTimer]);

  // Split name into staggered animated characters for the Welcome interstitial
  const welcomeWords = useMemo(() => {
    const words = nameInput.trim().split(/\s+/).filter(Boolean);
    let charIndex = 0;
    return words.map((word) => {
      const chars = Array.from(word).map((ch) => ({
        ch,
        index: charIndex++,
      }));
      return { word, chars };
    });
  }, [nameInput]);

  const selectedCount = selectedList.length;
  const countLabel =
    selectedCount < MIN_REQUIRED_ARTISTS
      ? `${selectedCount} of ${MIN_REQUIRED_ARTISTS} selected`
      : `${selectedCount} selected`;

  return (
    <div
      className={`hpx-onboard-root ${isExiting ? "is-exiting" : ""}`}
      aria-label="Personalize HeadPhonix"
    >
      {/* Animated gradient atmosphere from Welcome (1).html */}
      <div className="hpx-bg" aria-hidden="true">
        <div className="hpx-glow" />
        <div className="hpx-glow2" />
        <div className="hpx-depth" />
      </div>

      <div
        ref={containerRef}
        className={`hpx-scroll ${view === "artists" ? "is-artists-view" : ""}`}
      >
      <div className="hpx-main">
        {/* STEP 1: Name Entry */}
        {view === "entry" && (
          <section className="hpx-view hpx-entry" id="hpx-entry">
            <h1 className="hpx-h1">Enter Your Name</h1>
            <p className="hpx-sub">What should we call you?</p>
            <div className="hpx-field">
              <input
                ref={nameInputRef}
                id="hpx-name"
                className="hpx-name-input"
                type="text"
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (nameError) setNameError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleNameContinue();
                  }
                }}
                placeholder="Your name"
                autoComplete="given-name"
                maxLength={40}
                aria-label="Your name"
              />
              {nameError && <p className="hpx-error-hint">{nameError}</p>}
            </div>
            <AnimatedPillButton
              id="hpx-name-continue"
              label="Continue"
              generatingLabel="Starting"
              disabled={!nameInput.trim() || nameSubmitting}
              generating={nameSubmitting}
              onClick={handleNameContinue}
            />
          </section>
        )}

        {/* STEP 2: Animated Name Welcome Interstitial */}
        {view === "welcome" && (
          <section className="hpx-view" id="hpx-welcome">
            <p className="hpx-hi">Welcome,</p>
            <h1 className="hpx-who">
              {welcomeWords.map((w, wi) => (
                <React.Fragment key={`word-${wi}`}>
                  {wi > 0 && " "}
                  <span className="hpx-w">
                    {w.chars.map((c) => (
                      <span
                        key={`ch-${c.index}`}
                        className="hpx-c"
                        style={{ ["--i" as string]: c.index }}
                      >
                        {c.ch}
                      </span>
                    ))}
                  </span>
                </React.Fragment>
              ))}
            </h1>
            <div className="hpx-rule" />
          </section>
        )}

        {/* STEP 3: Favorite Artist Selection */}
        {view === "artists" && (
          <section className="hpx-view hpx-artists" id="hpx-artists">
            <h1 className="hpx-h1">Choose Your Favorite Artists</h1>
            <p className="hpx-sub">
              Pick the artists you love. We&apos;ll personalize your music experience around them.
            </p>

            <div className="hpx-search">
              <svg
                className="hpx-search-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input
                ref={searchInputRef}
                id="hpx-artist-search"
                className="hpx-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search artists"
                aria-label="Search artists"
                autoComplete="off"
              />
              {isSearching ? (
                <span className="hpx-search-spinner" aria-label="Searching" />
              ) : (
                searchQuery && (
                  <button
                    type="button"
                    className="hpx-search-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery("");
                      searchInputRef.current?.focus();
                    }}
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    >
                      <path d="M18 6L6 18M6 6l12 12" />
                    </svg>
                  </button>
                )
              )}
            </div>

            {selectedList.length > 0 && (
              <div className="hpx-selected-chips" aria-label="Selected artists">
                {selectedList.map((artist) => {
                  const key = artist.name.trim().toLowerCase();
                  return (
                    <button
                      key={`chip-${artist.id}-${key}`}
                      type="button"
                      className="hpx-chip"
                      onClick={() => handleToggleArtist(artist)}
                      aria-label={`Remove ${artist.name}`}
                    >
                      <span>{artist.name}</span>
                      <span className="hpx-chip-x" aria-hidden="true">×</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div
              className={`hpx-grid ${isSearching ? "is-searching" : ""}`}
              id="hpx-artist-grid"
            >
              {isLoadingInitial && !searchQuery.trim() && initialArtists.length === 0 ? (
                Array.from({ length: 12 }).map((_, idx) => (
                  <div key={`skel-${idx}`} className="hpx-skel-tile" aria-hidden="true">
                    <div className="hpx-skel-av" />
                    <div className="hpx-skel-nm" />
                  </div>
                ))
              ) : artistError && displayedArtists.length === 0 && !isSearching ? (
                <div className="hpx-empty-state">
                  <p>{artistError}</p>
                  <button
                    type="button"
                    className="hpx-retry-btn"
                    onClick={() => {
                      if (searchQuery.trim()) {
                        const q = searchQuery;
                        setSearchQuery("");
                        scheduleTimer(() => setSearchQuery(q), 20);
                      } else {
                        void loadInitialArtists(true);
                      }
                    }}
                  >
                    Try Again
                  </button>
                </div>
              ) : displayedArtists.length === 0 && !isSearching ? (
                <div className="hpx-empty-state">
                  <p>No artists found. Try another name.</p>
                </div>
              ) : (
                (displayedArtists.length > 0 ? displayedArtists : initialArtists).map((artist, idx) => {
                  const key = artist.name.trim().toLowerCase();
                  return (
                    <ArtistAvatarTile
                      key={`${artist.id}-${key}`}
                      artist={artist}
                      selected={selectedMap.has(key)}
                      priority={idx < 18}
                      onToggle={handleToggleArtist}
                    />
                  );
                })
              )}
            </div>
          </section>
        )}

        {/* STEP 4: Personalized Home Preparation Loading */}
        {view === "loading" && (
          <section className="hpx-view hpx-loading" id="hpx-loading">
            <div className="hpx-dots-loader" aria-hidden="true">
              <div className="hpx-dot-wrap">
                <div className="hpx-dot" />
              </div>
              <div className="hpx-dot-wrap">
                <div className="hpx-dot" />
              </div>
              <div className="hpx-dot-wrap">
                <div className="hpx-dot" />
              </div>
              <div className="hpx-dot-wrap">
                <div className="hpx-dot" />
              </div>
              <div className="hpx-dot-wrap">
                <div className="hpx-dot" />
              </div>
            </div>
            <h1 className="hpx-load-t">Preparing your HeadPhonix Home</h1>
            <div className="hpx-bar" role="progressbar" aria-valuenow={progressPercent} aria-valuemin={0} aria-valuemax={100}>
              <span
                className="hpx-bar-fill"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <p className="hpx-stat" key={statusMessage} aria-live="polite">
              {statusMessage}
            </p>
          </section>
        )}
      </div>
      </div>

      {view === "artists" && (
        <div className="hpx-dock">
          <p className="hpx-count" aria-live="polite">
            {countLabel}
          </p>
          <AnimatedPillButton
            id="hpx-artists-continue"
            label="Continue"
            generatingLabel="Building"
            disabled={selectedCount < MIN_REQUIRED_ARTISTS || artistsSubmitting}
            generating={artistsSubmitting}
            onClick={handleArtistsContinue}
          />
        </div>
      )}
    </div>
  );
};

export default HeadPhonixOnboarding;

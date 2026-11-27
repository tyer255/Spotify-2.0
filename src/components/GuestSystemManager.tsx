// src/components/GuestSystemManager.tsx
import { useEffect as useEffect3, useState as useState3 } from "react";
import { RefreshCw, AlertTriangle, X as X10 } from "lucide-react";
import { FastAverageColor as FastAverageColor2 } from "fast-average-color";
import { Fragment as Fragment3, jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
function safeStorageGet(key) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch (_10) {
    return null;
  }
}
function safeStorageSet(key, val) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(key, val);
  } catch (_10) {
  }
}
function safeStorageRemove(key) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch (_10) {
  }
}
function getOrCreateGuestId() {
  if (typeof window === "undefined") return "GUEST-8842-9104";
  try {
    let id3 = safeStorageGet("spotiz_guest_id");
    if (!id3 || !id3.startsWith("GUEST-")) {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let p12 = "";
      let p22 = "";
      for (let i10 = 0; i10 < 4; i10++) {
        p12 += chars.charAt(Math.floor(Math.random() * chars.length));
        p22 += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      id3 = `GUEST-${p12}-${p22}`;
      safeStorageSet("spotiz_guest_id", id3);
    }
    return id3;
  } catch (_10) {
    return "GUEST-8842-9104";
  }
}
function purgeLegacyLoginData() {
  if (typeof window === "undefined") return;
  try {
    if (window.indexedDB && indexedDB.deleteDatabase) {
      try {
        indexedDB.deleteDatabase("firebaseLocalStorageDb");
      } catch (_10) {
      }
    }
    const keysToRemove = [
      "spotify_saved_accounts",
      "spotiz_saved_accounts",
      "guest_prompt_shown",
      "spotify_login_popup_shown",
      "spotiz_auth_token",
      "spotiz_auth_user",
      "firebase:authUser",
      "firebase:host",
      "spotiz_guest_created_at"
    ];
    try {
      if (window.localStorage) {
        for (let i10 = localStorage.length - 1; i10 >= 0; i10--) {
          const key = localStorage.key(i10);
          if (key && (key.startsWith("firebase:") || key.startsWith("spotiz_auth_") || key.includes("saved_account") || keysToRemove.includes(key))) {
            safeStorageRemove(key);
          }
        }
      }
    } catch (_10) {
    }
    const oldAvatar = safeStorageGet("spotify_profile_avatar") || safeStorageGet("spotify_guest_avatar");
    if (oldAvatar && (oldAvatar.includes("googleusercontent") || oldAvatar.trim() === "")) {
      safeStorageRemove("spotify_profile_avatar");
      safeStorageRemove("spotify_guest_avatar");
    }
    const storedGuestName = safeStorageGet("spotify_guest_name");
    if (storedGuestName === "Your Name") {
      safeStorageRemove("spotify_guest_name");
    }
    const storedProfileName = safeStorageGet("spotify_profile_name");
    if (storedProfileName === "Your Name") {
      safeStorageRemove("spotify_profile_name");
    }
    try {
      sessionStorage.removeItem("guest_prompt_shown");
      sessionStorage.removeItem("spotify_login_popup_shown");
    } catch (_10) {
    }
  } catch (err) {
    console.warn("Could not purge legacy auth data:", err);
  }
}
var GuestSystemManager = () => {
  const [guestId, setGuestId] = useState3(getOrCreateGuestId());
  const [showResetModal, setShowResetModal] = useState3(false);
  const [toastMessage, setToastMessage] = useState3(null);
  useEffect3(() => {
    const currentId = getOrCreateGuestId();
    setGuestId(currentId);
    try {
      if (!safeStorageGet("spotiz_guest_system_v3_clean")) {
        purgeLegacyLoginData();
        safeStorageSet("spotiz_guest_system_v3_clean", "true");
      }
    } catch (_10) {
    }
    window.getHeadPhonixGuestId = () => getOrCreateGuestId();
    window.resetHeadPhonixGuestAccount = () => {
      setShowResetModal(true);
    };
    return () => {
      delete window.getHeadPhonixGuestId;
      delete window.resetHeadPhonixGuestAccount;
    };
  }, []);
  useEffect3(() => {
    if (!showResetModal) return;
    document.documentElement.classList.add("headphonix-modal-locked");
    document.body.classList.add("headphonix-modal-locked");
    const mainEl = document.querySelector("main");
    if (mainEl) {
      mainEl.style.overflow = "hidden";
      mainEl.style.touchAction = "none";
      mainEl.style.pointerEvents = "none";
    }
    const preventScroll = (e) => {
      if (e.cancelable) e.preventDefault();
    };
    window.addEventListener("touchmove", preventScroll, { passive: false, capture: true });
    window.addEventListener("wheel", preventScroll, { passive: false, capture: true });
    return () => {
      document.documentElement.classList.remove("headphonix-modal-locked");
      document.body.classList.remove("headphonix-modal-locked");
      if (mainEl) {
        mainEl.style.overflow = "";
        mainEl.style.touchAction = "";
        mainEl.style.pointerEvents = "";
      }
      window.removeEventListener("touchmove", preventScroll, { capture: true });
      window.removeEventListener("wheel", preventScroll, { capture: true });
    };
  }, [showResetModal]);
  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((current) => current === msg ? null : current);
    }, 2500);
  };
  const executeReset = () => {
    try {
      const keysToClear = [
        "spotify_liked_tracks",
        "spotiz-liked-songs",
        "spotify_user_playlists",
        "spotify_recent_history",
        "spotify_recent_items_guest",
        "spotify_interaction_stats",
        "spotify_saved_albums",
        "spotify_saved_albums_data",
        "spotify_saved_podcasts",
        "spotify_saved_podcasts_data",
        "spotify_offline_tracks",
        "spotify_profile_name",
        "spotify_guest_name",
        "spotify_profile_avatar",
        "spotify_followed_artists",
        "spotify_followed_artists_data",
        "spotiz_guest_created_at",
        "headphonix_onboarded",
        "headphonix_onboarding_completed_v1",
        "headphonix_onboarding_profile_v1",
        "headphonix_personalized_home_v1"
      ];
      keysToClear.forEach((k8) => safeStorageRemove(k8));
      try {
        delete (window as any).__headphonixPersonalizedHome;
        if (window.indexedDB && typeof indexedDB.deleteDatabase === "function") {
          indexedDB.deleteDatabase("headphonix_personalization_idb");
        }
      } catch (_10) {}
      purgeLegacyLoginData();
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let p12 = "";
      let p22 = "";
      for (let i10 = 0; i10 < 4; i10++) {
        p12 += chars.charAt(Math.floor(Math.random() * chars.length));
        p22 += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      const newId = `GUEST-${p12}-${p22}`;
      safeStorageSet("spotiz_guest_id", newId);
      setShowResetModal(false);
      showToast("Data cleared & New Guest ID generated. Reloading...");
      setTimeout(() => {
        window.location.reload();
      }, 500);
    } catch (err) {
      console.error("Reset error:", err);
      window.location.reload();
    }
  };
  useEffect3(() => {
    let fac = null;
    const colorCache = /* @__PURE__ */ new Map();
    const getDominantColor = async (src) => {
      if (!src || src.trim() === "") return "#38bdf8";
      if (colorCache.has(src)) return colorCache.get(src);
      try {
        if (!fac) fac = new FastAverageColor2();
        const res = await fac.getColorAsync(src, { algorithm: "dominant" });
        if (res && res.hex) {
          colorCache.set(src, res.hex);
          return res.hex;
        }
      } catch (_10) {
      }
      return "#38bdf8";
    };
    let profileObserver = null;
    let isUpdating = false;
    const updateProfileUI = () => {
      if (isUpdating) return;
      isUpdating = true;
      try {
        const unwantedCards = document.querySelectorAll(
          "#spotiz-guest-identity-card, .spotiz-guest-card"
        );
        unwantedCards.forEach((c8) => c8.remove());
        const container = document.getElementById("profile-view-container");
        if (!container) {
          if (profileObserver) {
            profileObserver.disconnect();
            profileObserver = null;
          }
          return;
        }
        if (!profileObserver) {
          profileObserver = new MutationObserver(() => {
            requestAnimationFrame(() => updateProfileUI());
          });
          profileObserver.observe(container, { childList: true, subtree: true });
        }
        const currentId = getOrCreateGuestId();
        const headerCard = document.getElementById("profile-header-card");
        if (headerCard) {
          const avatarBtn = headerCard.querySelector("#profile-avatar-btn");
          let avatarSrc = null;
          if (avatarBtn) {
            const oldInjected = avatarBtn.querySelectorAll(".avatar-g-initial");
            oldInjected.forEach((el4) => el4.remove());
            const img = avatarBtn.querySelector("img");
            if (!img || img.naturalWidth === 0 || !img.src) {
              const circleDiv = avatarBtn.querySelector("div.rounded-full");
              if (circleDiv) {
                (circleDiv as any).style.backgroundColor = "#38bdf8";
                const customName = safeStorageGet("spotify_guest_name") || safeStorageGet("spotify_profile_name") || "";
                const isDefault = !customName || customName === "Your Name" || customName === "Guest User" || customName === "Guest" || customName === "Guest Profile";
                const displayChar = isDefault ? "G" : customName.trim().charAt(0).toUpperCase();
                const svg = circleDiv.querySelector("svg");
                if (svg) {
                  const text = svg.querySelector("text");
                  if (text) {
                    text.setAttribute("fill", "#000000");
                    text.setAttribute("font-weight", "900");
                    text.setAttribute("font-size", "76");
                    text.textContent = displayChar;
                  }
                }
                const span = circleDiv.querySelector("span");
                if (span) {
                  span.style.color = "#000000";
                  span.style.fontWeight = "900";
                  span.style.fontSize = "clamp(4.5rem, 58%, 6.5rem)";
                  span.style.lineHeight = "1";
                  span.style.userSelect = "none";
                  span.textContent = displayChar;
                }
              }
            } else {
              avatarSrc = img.src;
            }
          }
          getDominantColor(avatarSrc).then((hexColor) => {
            if (!headerCard.isConnected) return;
            (headerCard as HTMLElement).style.background = `linear-gradient(135deg, ${hexColor}33 0%, rgba(24, 24, 27, 0.95) 55%, #101014 100%)`;
            (headerCard as HTMLElement).style.borderColor = `${hexColor}38`;
            (headerCard as HTMLElement).style.boxShadow = `0 20px 50px -12px ${hexColor}25, 0 10px 25px -5px rgba(0, 0, 0, 0.6)`;
            let glowOrb = headerCard.querySelector("#profile-card-ambient-glow");
            if (!glowOrb) {
              glowOrb = document.createElement("div");
              glowOrb.id = "profile-card-ambient-glow";
              glowOrb.className = "absolute -top-20 -left-20 w-80 h-80 rounded-full pointer-events-none blur-3xl transition-all duration-700 select-none";
              (glowOrb as HTMLElement).style.zIndex = "0";
              (glowOrb as HTMLElement).style.transform = "translateZ(0)";
              headerCard.insertBefore(glowOrb, headerCard.firstChild);
            }
            (glowOrb as HTMLElement).style.background = `radial-gradient(circle, ${hexColor}50 0%, ${hexColor}15 50%, transparent 75%)`;
          });
          let badgeEl = document.getElementById("profile-guest-badge");
          if (!badgeEl) {
            const nameContainer = headerCard.querySelector(
              ".space-y-2\\.5, .space-y-3"
            );
            if (nameContainer) {
              badgeEl = document.createElement("div");
              badgeEl.id = "profile-guest-badge";
              badgeEl.className = "inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-neutral-300 text-xs font-mono font-medium mt-1 select-none shadow-sm";
              badgeEl.innerHTML = `
                <span class="w-2 h-2 rounded-full bg-white"></span>
                <span class="text-neutral-400">Guest ID:</span>
                <span id="profile-guest-id-text" class="text-white font-bold tracking-wider">${currentId}</span>
              `;
              const followingDiv = nameContainer.querySelector(
                ".flex.items-center.justify-center.sm\\:justify-start.gap-4"
              );
              if (followingDiv) {
                nameContainer.insertBefore(badgeEl, followingDiv);
              } else {
                nameContainer.appendChild(badgeEl);
              }
            }
          } else {
            const textEl = badgeEl.querySelector("#profile-guest-id-text");
            if (textEl && textEl.textContent !== currentId) {
              textEl.textContent = currentId;
            }
          }
          const buttons = Array.from(headerCard.querySelectorAll("button"));
          const logoutBtn = buttons.find(
            (b8) => b8.textContent?.trim() === "Log out"
          );
          if (logoutBtn) {
            logoutBtn.textContent = "Reset Guest ID";
            logoutBtn.className = "bg-zinc-800 text-neutral-300 hover:text-white border border-white/10 p-2.5 rounded-full hover:bg-zinc-700 hover:scale-105 transition-all text-xs font-semibold px-4 cursor-pointer";
            logoutBtn.onclick = (e) => {
              e.preventDefault();
              e.stopPropagation();
              setShowResetModal(true);
            };
          }
        }
      } finally {
        isUpdating = false;
      }
    };
    updateProfileUI();
    const onNavOrView = () => {
      requestAnimationFrame(updateProfileUI);
    };
    window.addEventListener("spotiz:navigate", onNavOrView);
    window.addEventListener("spotiz:viewchange", onNavOrView);
    window.addEventListener("popstate", onNavOrView);
    window.addEventListener("focus", onNavOrView);
    return () => {
      window.removeEventListener("spotiz:navigate", onNavOrView);
      window.removeEventListener("spotiz:viewchange", onNavOrView);
      window.removeEventListener("popstate", onNavOrView);
      window.removeEventListener("focus", onNavOrView);
      if (profileObserver) {
        profileObserver.disconnect();
      }
      if (fac) {
        fac.destroy();
      }
    };
  }, []);
  return /* @__PURE__ */ jsxs2(Fragment3, { children: [
    toastMessage && /* @__PURE__ */ jsxs2("div", { className: "fixed bottom-24 left-1/2 -translate-x-1/2 z-[999999] px-5 py-2.5 bg-neutral-900/95 text-white border border-white/30 rounded-full shadow-2xl flex items-center gap-2.5 text-xs font-semibold backdrop-blur-md animate-in fade-in slide-in-from-bottom-2 duration-200", children: [
      /* @__PURE__ */ jsx3("span", { className: "w-2 h-2 rounded-full bg-white" }),
      /* @__PURE__ */ jsx3("span", { children: toastMessage })
    ] }),
    showResetModal && /* @__PURE__ */ jsx3(
      "div",
      {
        id: "spotiz-reset-guest-modal",
        className: "fixed inset-0 z-[9999999] bg-black/90 flex items-center justify-center p-4 pointer-events-auto select-none",
        style: {
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: "100vw",
          height: "100dvh",
          minHeight: "-webkit-fill-available",
          touchAction: "none",
          overscrollBehavior: "none",
          zIndex: 9999999,
          transform: "translateZ(0)",
          WebkitTransform: "translate3d(0, 0, 0)"
        },
        onClick: () => setShowResetModal(false),
        children: /* @__PURE__ */ jsxs2(
          "div",
          {
            className: "w-full max-w-md bg-neutral-900 border border-white/15 rounded-3xl p-6 shadow-2xl space-y-5 text-white relative m-auto",
            style: {
              transform: "translateZ(0)",
              WebkitTransform: "translate3d(0, 0, 0)",
              willChange: "transform"
            },
            onClick: (e) => e.stopPropagation(),
            children: [
              /* @__PURE__ */ jsxs2("div", { className: "flex items-start justify-between gap-4", children: [
                /* @__PURE__ */ jsx3("div", { className: "w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center flex-shrink-0", children: /* @__PURE__ */ jsx3(AlertTriangle, { className: "w-6 h-6" }) }),
                /* @__PURE__ */ jsx3(
                  "button",
                  {
                    type: "button",
                    onClick: () => setShowResetModal(false),
                    className: "w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-neutral-400 hover:text-white transition-colors cursor-pointer",
                    children: /* @__PURE__ */ jsx3(X10, { className: "w-4 h-4" })
                  }
                )
              ] }),
              /* @__PURE__ */ jsxs2("div", { className: "space-y-2", children: [
                /* @__PURE__ */ jsx3("h3", { className: "text-xl font-bold text-white tracking-tight", children: "Reset Guest ID & Clear Data?" }),
                /* @__PURE__ */ jsxs2("p", { className: "text-sm text-neutral-400 leading-relaxed", children: [
                  "This will delete your local playlists, liked songs, and listening history from this device, and issue a brand-new unique",
                  " ",
                  /* @__PURE__ */ jsx3("span", { className: "font-mono font-bold text-white", children: "Guest ID" }),
                  "."
                ] })
              ] }),
              /* @__PURE__ */ jsxs2("div", { className: "p-3.5 rounded-xl bg-black/50 border border-white/5 text-xs text-neutral-300 flex items-center justify-between font-mono", children: [
                /* @__PURE__ */ jsx3("span", { className: "text-neutral-400", children: "Current ID:" }),
                /* @__PURE__ */ jsx3("span", { className: "text-white font-bold", children: guestId })
              ] }),
              /* @__PURE__ */ jsxs2("div", { className: "flex items-center justify-end gap-3 pt-2", children: [
                /* @__PURE__ */ jsx3(
                  "button",
                  {
                    type: "button",
                    onClick: () => setShowResetModal(false),
                    className: "px-4 py-2 rounded-full border border-white/10 hover:bg-white/5 text-neutral-300 hover:text-white text-xs font-semibold transition-colors cursor-pointer",
                    children: "Cancel"
                  }
                ),
                /* @__PURE__ */ jsxs2(
                  "button",
                  {
                    type: "button",
                    onClick: executeReset,
                    className: "px-5 py-2 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-bold shadow-lg hover:scale-105 active:scale-95 transition-all flex items-center gap-2 cursor-pointer",
                    children: [
                      /* @__PURE__ */ jsx3(RefreshCw, { className: "w-3.5 h-3.5" }),
                      /* @__PURE__ */ jsx3("span", { children: "Reset & Clear" })
                    ]
                  }
                )
              ] })
            ]
          }
        )
      }
    )
  ] });
};

export { GuestSystemManager };

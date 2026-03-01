import { getPlatformFromUrl } from "./platforms";

export const MODES = new Set(["video", "audio", "combined"]);

export function parseUrlPayload(url) {
  if (typeof url !== "string" || !url.trim()) {
    return { ok: false, error: "Please provide a valid URL." };
  }

  const normalized = url.trim();
  const platform = getPlatformFromUrl(normalized);

  if (!platform) {
    return {
      ok: false,
      error: "Unsupported link. Use YouTube, Twitter (X), Instagram, Snapchat, or Threads URLs.",
    };
  }

  return { ok: true, url: normalized, platform };
}

export function parseDownloadPayload(payload = {}) {
  const parsedUrl = parseUrlPayload(payload.url);
  if (!parsedUrl.ok) {
    return parsedUrl;
  }

  const mode = typeof payload.mode === "string" ? payload.mode.trim() : "";
  if (!MODES.has(mode)) {
    return { ok: false, error: "Invalid mode. Use video, audio, or combined." };
  }

  const quality = typeof payload.quality === "string" ? payload.quality.trim() : "";

  return {
    ok: true,
    url: parsedUrl.url,
    platform: parsedUrl.platform,
    mode,
    quality,
  };
}

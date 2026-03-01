import { SUPPORTED_PLATFORMS } from "./downloader-config";

function normalizeHost(host) {
  return host.toLowerCase().replace(/^www\./, "");
}

export function getPlatformFromUrl(url) {
  try {
    const parsed = new URL(url);
    const host = normalizeHost(parsed.hostname);

    const platform = SUPPORTED_PLATFORMS.find((item) =>
      item.hosts.some((candidate) => normalizeHost(candidate) === host),
    );

    return platform?.name || null;
  } catch {
    return null;
  }
}

export function isSupportedUrl(url) {
  return Boolean(getPlatformFromUrl(url));
}

export function sanitizeForDownloadName(value) {
  const clean = value
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.slice(0, 120) || "download";
}

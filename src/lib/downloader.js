import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { ensureDownloadDirectory, findJobOutputFile } from "./download-store";
import { FFMPEG_LOCATION, LOCAL_YT_DLP_BIN, YT_DLP_BIN } from "./downloader-config";

if (!globalThis.__allDownloaderToolBootstrapState) {
  globalThis.__allDownloaderToolBootstrapState = {
    ytDlpBinaryPromise: null,
  };
}

const toolBootstrapState = globalThis.__allDownloaderToolBootstrapState;
const MEDIA_INFO_TIMEOUT_MS = 45_000;
const YT_DLP_BOOTSTRAP_TIMEOUT_MS = 30_000;

function isMissingExecutableError(error) {
  return error?.code === "ENOENT";
}

function isBusyExecutableError(error) {
  return error?.code === "EBUSY" || error?.code === "EPERM" || error?.code === "ETXTBSY";
}

function isTimeoutError(error) {
  return error?.code === "ETIMEDOUT";
}

function hasCustomBinaryOverride() {
  const configured = process.env.YT_DLP_BIN?.trim();
  if (!configured) {
    return false;
  }

  const normalized = configured.toLowerCase();
  return normalized !== "yt-dlp" && normalized !== "yt-dlp.exe";
}

function buildMissingYtDlpMessage(command, autoDownloadError = null) {
  const hasExplicitBinary = hasCustomBinaryOverride();
  let message = `Unable to run '${command}'. `;

  if (hasExplicitBinary) {
    message += "Ensure YT_DLP_BIN points to a valid executable path.";
  } else {
    message += `Install yt-dlp and ensure it is in PATH, set YT_DLP_BIN, or place it at '${LOCAL_YT_DLP_BIN}'.`;
  }

  if (autoDownloadError) {
    message += ` Auto-download failed: ${autoDownloadError?.message || String(autoDownloadError)}.`;
  }

  return message;
}

function toSafeErrorMessage(error, { command = YT_DLP_BIN, autoDownloadError = null } = {}) {
  if (isMissingExecutableError(error)) {
    return buildMissingYtDlpMessage(command, autoDownloadError);
  }

  if (isBusyExecutableError(error)) {
    return `Unable to run '${command}' because the executable file is busy. Try again in a few seconds.`;
  }

  if (isTimeoutError(error)) {
    return `yt-dlp timed out while processing this request. Try again or use another link.`;
  }

  return error?.message || "Download failed.";
}

function removeFileIfExists(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignore temporary file cleanup failures.
  }
}

function getTemporaryBinaryPath() {
  const suffix = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${LOCAL_YT_DLP_BIN}.tmp-${suffix}`;
}

async function ensureLocalYtDlpBinary() {
  if (fs.existsSync(LOCAL_YT_DLP_BIN)) {
    return LOCAL_YT_DLP_BIN;
  }

  if (!toolBootstrapState.ytDlpBinaryPromise) {
    toolBootstrapState.ytDlpBinaryPromise = (async () => {
      fs.mkdirSync(path.dirname(LOCAL_YT_DLP_BIN), { recursive: true });
      const tempBinaryPath = getTemporaryBinaryPath();

      try {
        const ytDlpWrapModule = await import("yt-dlp-wrap");
        const YTDlpWrap = ytDlpWrapModule?.default || ytDlpWrapModule;

        if (typeof YTDlpWrap?.downloadFromGithub !== "function") {
          throw new Error("yt-dlp-wrap download helper is unavailable.");
        }

        await withTimeout(
          YTDlpWrap.downloadFromGithub(tempBinaryPath),
          YT_DLP_BOOTSTRAP_TIMEOUT_MS,
          "Timed out downloading yt-dlp from GitHub.",
        );

        // Another request/process may have already completed bootstrap.
        if (fs.existsSync(LOCAL_YT_DLP_BIN)) {
          removeFileIfExists(tempBinaryPath);
          return LOCAL_YT_DLP_BIN;
        }

        fs.renameSync(tempBinaryPath, LOCAL_YT_DLP_BIN);
        return LOCAL_YT_DLP_BIN;
      } finally {
        removeFileIfExists(tempBinaryPath);
      }
    })().finally(() => {
        toolBootstrapState.ytDlpBinaryPromise = null;
      });
  }

  return toolBootstrapState.ytDlpBinaryPromise;
}

function getBinaryCandidates() {
  const hasExplicitBinary = hasCustomBinaryOverride();
  const candidates = [YT_DLP_BIN];

  if (!hasExplicitBinary && process.platform === "win32") {
    candidates.push("yt-dlp.exe");
  }

  if (!hasExplicitBinary && fs.existsSync(LOCAL_YT_DLP_BIN)) {
    candidates.push(LOCAL_YT_DLP_BIN);
  }

  return [...new Set(candidates)];
}

function spawnYtDlp(binary, args, { onLine, timeoutMs = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timer = null;
    let settled = false;

    const handleChunk = (chunk, collector) => {
      const text = chunk.toString();
      collector(text);

      if (!onLine) {
        return;
      }

      const lines = text.split(/\r?\n|\r/g).filter(Boolean);
      for (const line of lines) {
        onLine(line);
      }
    };

    const finalize = (handler) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      handler();
    };

    if (timeoutMs > 0) {
      timer = setTimeout(() =>
        finalize(() => {
          const timeoutError = new Error("yt-dlp command timed out.");
          timeoutError.code = "ETIMEDOUT";
          try {
            child.kill("SIGKILL");
          } catch {
            // Ignore kill failures on timeout.
          }
          reject(timeoutError);
        }), timeoutMs);
    }

    child.stdout.on("data", (chunk) => {
      handleChunk(chunk, (text) => {
        stdout += text;
      });
    });

    child.stderr.on("data", (chunk) => {
      handleChunk(chunk, (text) => {
        stderr += text;
      });
    });

    child.on("error", (error) => finalize(() => reject(error)));
    child.on("close", (code) => finalize(() => resolve({ code, stdout, stderr })));
  });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, timeoutMs, message) {
  if (!timeoutMs || timeoutMs <= 0) {
    return promise;
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const timeoutError = new Error(message);
      timeoutError.code = "ETIMEDOUT";
      reject(timeoutError);
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

async function spawnYtDlpWithRetry(binary, args, { onLine, timeoutMs = 0, retries = 2 } = {}) {
  let attempt = 0;

  while (true) {
    try {
      return await spawnYtDlp(binary, args, { onLine, timeoutMs });
    } catch (error) {
      if (!isBusyExecutableError(error) || attempt >= retries) {
        throw error;
      }

      attempt += 1;
      await wait(250 * attempt);
    }
  }
}

async function runYtDlp(args, { onLine, timeoutMs = 0 } = {}) {
  const hasExplicitBinary = hasCustomBinaryOverride();
  const binaries = getBinaryCandidates();
  let lastMissingError = null;
  let lastAttemptedBinary = YT_DLP_BIN;

  for (const binary of binaries) {
    lastAttemptedBinary = binary;

    try {
      return await spawnYtDlpWithRetry(binary, args, { onLine, timeoutMs });
    } catch (error) {
      if (!isMissingExecutableError(error)) {
        throw new Error(toSafeErrorMessage(error, { command: binary }));
      }
      lastMissingError = error;
    }
  }

  if (hasExplicitBinary) {
    throw new Error(
      toSafeErrorMessage(lastMissingError || new Error("yt-dlp binary was not found."), {
        command: lastAttemptedBinary,
      }),
    );
  }

  try {
    const localBinary = await ensureLocalYtDlpBinary();
    return await spawnYtDlpWithRetry(localBinary, args, { onLine, timeoutMs });
  } catch (error) {
    if (isMissingExecutableError(error)) {
      throw new Error(toSafeErrorMessage(error, { command: LOCAL_YT_DLP_BIN }));
    }

    throw new Error(
      toSafeErrorMessage(lastMissingError || error, {
        command: lastAttemptedBinary,
        autoDownloadError: error,
      }),
    );
  }
}

function getBestJsonBlock(output) {
  const trimmed = output.trim();
  if (!trimmed) {
    throw new Error("No metadata was returned by yt-dlp.");
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    const lines = trimmed.split("\n").map((line) => line.trim());
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      const line = lines[index];
      if (line.startsWith("{") && line.endsWith("}")) {
        try {
          return JSON.parse(line);
        } catch {
          // Keep scanning.
        }
      }
    }
  }

  throw new Error("Unable to parse metadata returned by yt-dlp.");
}

function sortNumeric(values) {
  return [...values].sort((a, b) => a - b);
}

export function extractQualityOptions(formats = []) {
  const heights = new Set();
  const audioBitrates = new Set();

  for (const format of formats) {
    if (format?.vcodec && format.vcodec !== "none" && Number.isFinite(format.height)) {
      heights.add(Math.round(format.height));
    }

    if (format?.acodec && format.acodec !== "none" && format.vcodec === "none") {
      const abr = Number(format.abr || format.tbr);
      if (Number.isFinite(abr) && abr > 0) {
        audioBitrates.add(Math.round(abr));
      }
    }
  }

  const video = sortNumeric(heights)
    .filter((value) => value >= 144)
    .map((value) => `${value}p`);

  const audio = sortNumeric(audioBitrates)
    .filter((value) => value >= 48)
    .map((value) => `${value}k`);

  return {
    video: video.length ? video : ["144p", "360p", "720p", "1080p"],
    audio: audio.length ? audio : ["96k", "128k", "192k", "320k"],
  };
}

function parseHeight(quality) {
  if (!quality) {
    return null;
  }
  const value = Number(String(quality).replace("p", ""));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function buildDownloadArgs({ url, mode, quality, jobId }) {
  const outputTemplate = path.join(process.cwd(), ".downloads", `${jobId}.%(ext)s`);
  const args = ["--no-playlist", "--newline", "--no-warnings", "-o", outputTemplate];
  const height = parseHeight(quality);

  if (FFMPEG_LOCATION) {
    args.push("--ffmpeg-location", FFMPEG_LOCATION);
  }

  if (mode === "audio") {
    const qualityMap = {
      "320k": "0",
      "256k": "1",
      "192k": "2",
      "160k": "3",
      "128k": "5",
      "96k": "7",
    };

    args.push("-f", "bestaudio", "-x", "--audio-format", "mp3", "--audio-quality", qualityMap[quality] || "0");
  }

  if (mode === "video") {
    const format = height ? `bestvideo[height<=${height}]` : "bestvideo";
    args.push("-f", format, "--remux-video", "mp4");
  }

  if (mode === "combined") {
    const format = height
      ? `bestvideo[height<=${height}]+bestaudio/best[height<=${height}]`
      : "bestvideo+bestaudio/best";
    args.push("-f", format, "--merge-output-format", "mp4");
  }

  args.push(url);
  return args;
}

export async function getMediaInfo(url) {
  const args = ["-J", "--no-playlist", "--skip-download", "--no-warnings", url];
  if (FFMPEG_LOCATION) {
    args.splice(args.length - 1, 0, "--ffmpeg-location", FFMPEG_LOCATION);
  }
  const result = await runYtDlp(args, { timeoutMs: MEDIA_INFO_TIMEOUT_MS });

  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || "Unable to inspect media.");
  }

  const payload = getBestJsonBlock(result.stdout);
  const qualities = extractQualityOptions(payload.formats || []);

  return {
    title: payload.title || "Untitled",
    thumbnail: payload.thumbnail || null,
    duration: payload.duration || null,
    qualities,
  };
}

function parseProgress(line) {
  const match = line.match(/(\d{1,3}(?:\.\d+)?)%/);
  if (!match) {
    return null;
  }
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return Math.max(0, Math.min(100, parsed));
}

export async function runDownloadJob({ url, mode, quality, jobId, onUpdate }) {
  ensureDownloadDirectory();

  onUpdate({
    status: "processing",
    progress: 1,
  });

  const details = await getMediaInfo(url);

  onUpdate({
    status: "processing",
    progress: 2,
    title: details.title,
    thumbnail: details.thumbnail,
  });

  const args = buildDownloadArgs({ url, mode, quality, jobId });
  const result = await runYtDlp(args, {
    onLine: (line) => {
      const progress = parseProgress(line);
      if (progress !== null) {
        onUpdate({
          status: "processing",
          progress: Math.max(2, Math.round(progress)),
        });
      }
    },
  });

  if (result.code !== 0) {
    const stderr = result.stderr.trim();
    throw new Error(stderr || "yt-dlp returned a non-zero exit code.");
  }

  const filePath = findJobOutputFile(jobId);
  if (!filePath) {
    throw new Error("Download finished but output file was not found.");
  }

  return {
    filePath,
    title: details.title,
    thumbnail: details.thumbnail,
  };
}

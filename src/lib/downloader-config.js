import os from "node:os";
import path from "node:path";

export const SUPPORTED_PLATFORMS = [
  { name: "YouTube", hosts: ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"] },
  { name: "Twitter (X)", hosts: ["x.com", "www.x.com", "twitter.com", "www.twitter.com"] },
  { name: "Instagram", hosts: ["instagram.com", "www.instagram.com"] },
  { name: "Snapchat", hosts: ["snapchat.com", "www.snapchat.com"] },
  { name: "Threads", hosts: ["threads.net", "www.threads.net"] },
];

export const DOWNLOAD_DIR = path.join(process.cwd(), ".downloads");
export const JOB_TTL_MS = 30 * 60 * 1000;
export const YT_DLP_BIN = process.env.YT_DLP_BIN || "yt-dlp";
export const FFMPEG_LOCATION = (process.env.FFMPEG_LOCATION || process.env.FFMPEG_BIN || "").trim();
export const LOCAL_TOOLS_DIR =
  process.env.ALL_DOWNLOADER_TOOLS_DIR || path.join(os.homedir(), ".all-downloader", "tools");
export const LOCAL_YT_DLP_BIN = path.join(LOCAL_TOOLS_DIR, process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp");

import fs from "node:fs";
import path from "node:path";
import { DOWNLOAD_DIR, JOB_TTL_MS } from "./downloader-config";

if (!globalThis.__allDownloaderJobs) {
  globalThis.__allDownloaderJobs = new Map();
}

const jobs = globalThis.__allDownloaderJobs;

export function ensureDownloadDirectory() {
  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
  }
}

export function setJob(job) {
  jobs.set(job.id, { ...job, updatedAt: Date.now() });
}

export function updateJob(id, patch) {
  const existing = jobs.get(id);
  if (!existing) {
    return null;
  }

  const next = { ...existing, ...patch, updatedAt: Date.now() };
  jobs.set(id, next);
  return next;
}

export function getJob(id) {
  return jobs.get(id) || null;
}

function removeJobArtifacts(job) {
  if (!job?.filePath) {
    return;
  }

  try {
    if (fs.existsSync(job.filePath)) {
      fs.unlinkSync(job.filePath);
    }
  } catch {
    // Ignore cleanup failures.
  }
}

export function cleanupExpiredJobs() {
  const now = Date.now();

  for (const [id, job] of jobs.entries()) {
    const age = now - (job.updatedAt || job.createdAt || now);
    if (age > JOB_TTL_MS) {
      removeJobArtifacts(job);
      jobs.delete(id);
    }
  }
}

export function findJobOutputFile(jobId) {
  ensureDownloadDirectory();
  const entries = fs.readdirSync(DOWNLOAD_DIR);
  const matches = entries
    .filter((entry) => entry.startsWith(`${jobId}.`))
    .map((entry) => path.join(DOWNLOAD_DIR, entry));

  if (!matches.length) {
    return null;
  }

  matches.sort((a, b) => {
    const aStat = fs.statSync(a).mtimeMs;
    const bStat = fs.statSync(b).mtimeMs;
    return bStat - aStat;
  });

  return matches[0];
}

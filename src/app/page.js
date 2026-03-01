"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";

const MODE_OPTIONS = [
  { id: "combined", label: "Video + Audio", details: "MP4" },
  { id: "video", label: "Video Only", details: "No audio" },
  { id: "audio", label: "Audio Only", details: "MP3" },
];

const SUPPORTED = ["YouTube", "Twitter (X)", "Instagram", "Snapchat", "Threads"];

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 1) return "Unknown duration";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hours = Math.floor(mins / 60);
  const minuteRest = mins % 60;
  if (hours > 0) {
    return `${hours}:${String(minuteRest).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${minuteRest}:${String(secs).padStart(2, "0")}`;
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState("combined");
  const [quality, setQuality] = useState("");
  const [media, setMedia] = useState(null);
  const [job, setJob] = useState(null);
  const [jobId, setJobId] = useState("");
  const [autoDownloadedJobId, setAutoDownloadedJobId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const qualityOptions = useMemo(() => {
    if (!media?.qualities) {
      return mode === "audio" ? ["96k", "128k", "192k", "320k"] : ["144p", "360p", "720p", "1080p"];
    }
    return mode === "audio" ? media.qualities.audio : media.qualities.video;
  }, [media, mode]);

  const statusLabel = useMemo(() => {
    if (job?.status === "completed") return "Ready to download";
    if (job?.status === "failed") return "Download failed";
    if (job && ["queued", "processing"].includes(job.status)) return "Processing";
    return "Idle";
  }, [job]);

  useEffect(() => {
    if (!qualityOptions.length) {
      setQuality("");
      return;
    }

    if (!qualityOptions.includes(quality)) {
      setQuality(qualityOptions[0]);
    }
  }, [quality, qualityOptions]);

  const jobStatus = job?.status;
  const completedDownloadUrl = job?.status === "completed" ? job.downloadUrl : "";
  const completedJobId = job?.status === "completed" ? job.id : "";

  useEffect(() => {
    if (!jobId) return undefined;
    if (!jobStatus || !["queued", "processing"].includes(jobStatus)) return undefined;

    let mounted = true;

    const poll = async () => {
      try {
        const response = await fetch(`/api/progress/${jobId}`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error || "Unable to fetch progress.");
        }
        if (mounted) {
          setJob(payload.job);
        }
      } catch (pollError) {
        if (mounted) {
          setError(pollError.message);
        }
      }
    };

    poll();
    const timer = setInterval(poll, 1200);

    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [jobId, jobStatus]);

  useEffect(() => {
    if (!completedDownloadUrl || !completedJobId) {
      return;
    }

    if (autoDownloadedJobId === completedJobId) {
      return;
    }

    const link = document.createElement("a");
    link.href = completedDownloadUrl;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setAutoDownloadedJobId(completedJobId);
  }, [autoDownloadedJobId, completedDownloadUrl, completedJobId]);

  async function analyzeUrl(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    setMedia(null);
    setJob(null);
    setJobId("");
    setAutoDownloadedJobId("");

    try {
      const response = await fetch("/api/info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const payload = await response.json();

      if (!response.ok) {
        const message = payload.error || "Unable to analyze this URL.";
        throw new Error(payload.hint ? `${message} ${payload.hint}` : message);
      }

      setMedia(payload.media);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function startDownload() {
    if (!media) {
      setError("Analyze the link first.");
      return;
    }

    setError("");
    setBusy(true);
    setJob(null);
    setJobId("");
    setAutoDownloadedJobId("");

    try {
      const response = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url,
          mode,
          quality,
        }),
      });
      const payload = await response.json();

      if (!response.ok) {
        const message = payload.error || "Unable to start download.";
        throw new Error(payload.hint ? `${message} ${payload.hint}` : message);
      }

      setJobId(payload.jobId);
      setJob({
        status: "queued",
        progress: 0,
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden px-4 py-10 sm:px-8 lg:px-14">
      <div className="mesh-overlay pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-white/45 to-transparent" />

      <div className="relative mx-auto flex w-full max-w-5xl flex-col gap-8">
        <section className="fade-up glass-card relative overflow-hidden rounded-3xl p-6 sm:p-10">
          <span className="orb orb-a" />
          <span className="orb orb-b" />

          <div className="relative z-10 flex flex-col gap-6">
            <div className="flex flex-col gap-4">
              <p className="w-fit rounded-full border border-[var(--line)] bg-white/70 px-3 py-1 text-xs tracking-[0.12em] text-[var(--muted)] uppercase">
                Fast Multi-Platform Downloader
              </p>

              <div className="max-w-2xl">
                <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
                  Download Video and Audio with One Link
                </h1>
                <p className="mt-3 text-sm leading-6 text-[var(--muted)] sm:text-base">
                  Analyze a supported URL, pick format and quality, then download with live progress updates.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {SUPPORTED.map((platform) => (
                  <span
                    key={platform}
                    className="rounded-full border border-[var(--line)] bg-white/85 px-3 py-1 text-xs font-medium text-[var(--muted)]"
                  >
                    {platform}
                  </span>
                ))}
              </div>
            </div>

            <form className="grid gap-4" onSubmit={analyzeUrl}>
              <label className="text-sm font-medium text-[var(--muted)]" htmlFor="sourceUrl">
                Video or Post URL
              </label>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  id="sourceUrl"
                  type="url"
                  required
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="h-12 w-full rounded-xl border border-[var(--line)] bg-white px-4 text-sm outline-none transition focus:border-[var(--brand)] focus:ring-3 focus:ring-cyan-100"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="h-12 rounded-xl bg-[var(--brand)] px-6 text-sm font-semibold text-white transition hover:bg-[var(--brand-strong)] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {busy ? "Analyzing..." : "Analyze Link"}
                </button>
              </div>
            </form>

            <div className="grid gap-4 sm:grid-cols-3">
              {MODE_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setMode(option.id)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    mode === option.id
                      ? "border-[var(--brand)] bg-cyan-50"
                      : "border-[var(--line)] bg-white hover:border-slate-300"
                  }`}
                >
                  <p className="text-sm font-semibold">{option.label}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">{option.details}</p>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="flex min-w-[220px] flex-col gap-2 text-sm text-[var(--muted)]">
                Quality
                <select
                  value={quality}
                  onChange={(event) => setQuality(event.target.value)}
                  className="h-11 rounded-xl border border-[var(--line)] bg-white px-3 text-sm text-[var(--foreground)] outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-cyan-100"
                >
                  {qualityOptions.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={startDownload}
                disabled={busy || !media || !url.trim()}
                className="h-11 rounded-xl bg-[var(--accent)] px-6 text-sm font-semibold text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {busy ? "Preparing..." : "Download"}
              </button>
            </div>

            {error ? (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
            ) : null}
          </div>
        </section>

        <section className="fade-up glass-card rounded-3xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Progress + Media</h2>
            <span className="rounded-full border border-[var(--line)] bg-white/75 px-3 py-1 font-mono text-xs text-[var(--muted)]">
              {Math.round(job?.progress || 0)}%
            </span>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
            <div className="rounded-2xl border border-[var(--line)] bg-white/80 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[var(--muted)]">{statusLabel}</span>
              </div>

              <div className="mt-3 h-3 rounded-full bg-slate-200">
                <div
                  style={{ width: `${Math.round(job?.progress || 0)}%` }}
                  className="progress-shimmer h-3 rounded-full bg-gradient-to-r from-cyan-500 via-sky-500 to-emerald-500 transition-all duration-500"
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {job?.downloadUrl ? (
                  <a
                    href={job.downloadUrl}
                    className="inline-flex items-center rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--brand-strong)]"
                  >
                    Download File
                  </a>
                ) : null}
                {job?.error ? <p className="text-sm text-rose-700">{job.error}</p> : null}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--line)] bg-white/80 p-4">
              {media ? (
                <div className="space-y-3">
                  {media.thumbnail ? (
                    <Image
                      src={media.thumbnail}
                      alt={media.title}
                      width={640}
                      height={360}
                      unoptimized
                      className="aspect-video w-full rounded-xl border border-[var(--line)] object-cover"
                    />
                  ) : null}
                  <div>
                    <p className="text-sm font-semibold">{media.title}</p>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {media.platform} | {formatDuration(media.duration)}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-[var(--line)] bg-white/70 px-4 py-6 text-sm text-[var(--muted)]">
                  Analyze a link to preview media details here.
                </p>
              )}
            </div>
          </div>
        </section>

        <footer className="px-2 text-xs text-[var(--muted)]">
          Download only content you have rights to access. Platform terms still apply.
        </footer>
      </div>
    </main>
  );
}


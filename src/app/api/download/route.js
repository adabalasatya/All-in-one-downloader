import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { runDownloadJob } from "@/lib/downloader";
import { cleanupExpiredJobs, setJob, updateJob } from "@/lib/download-store";
import { parseDownloadPayload } from "@/lib/request-validation";
import { sanitizeForDownloadName } from "@/lib/platforms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function classifyError(error) {
  const message = error?.message || "Unable to start download.";
  const lowered = message.toLowerCase();
  const dependencyIssue =
    (lowered.includes("unable to run") && lowered.includes("yt-dlp")) || lowered.includes("ffmpeg");

  if (dependencyIssue) {
    return {
      status: 503,
      message,
      hint: "Ensure yt-dlp and ffmpeg are available, or set YT_DLP_BIN and FFMPEG_LOCATION to working binary paths.",
    };
  }

  return { status: 500, message, hint: null };
}

export async function POST(request) {
  cleanupExpiredJobs();

  try {
    const body = await request.json();
    const validation = parseDownloadPayload(body);

    if (!validation.ok) {
      return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
    }

    const id = randomUUID();
    const now = Date.now();

    setJob({
      id,
      url: validation.url,
      platform: validation.platform,
      mode: validation.mode,
      quality: validation.quality,
      status: "queued",
      progress: 0,
      filePath: null,
      fileName: null,
      title: null,
      thumbnail: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    });

    runDownloadJob({
      url: validation.url,
      mode: validation.mode,
      quality: validation.quality,
      jobId: id,
      onUpdate: (patch) => updateJob(id, patch),
    })
      .then((result) => {
        const extension = path.extname(result.filePath).replace(".", "") || "bin";
        const safeBase = sanitizeForDownloadName(result.title || `download-${id}`);

        updateJob(id, {
          status: "completed",
          progress: 100,
          filePath: result.filePath,
          fileName: `${safeBase}.${extension}`,
          title: result.title,
          thumbnail: result.thumbnail,
          error: null,
        });
      })
      .catch((error) => {
        updateJob(id, {
          status: "failed",
          error: error?.message || "Download failed.",
        });
    });

    return NextResponse.json({ ok: true, jobId: id }, { status: 202 });
  } catch (error) {
    const normalized = classifyError(error);
    console.error("POST /api/download failed:", error);

    return NextResponse.json(
      {
        ok: false,
        error: normalized.message,
        hint: normalized.hint,
      },
      { status: normalized.status },
    );
  }
}

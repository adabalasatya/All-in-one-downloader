import { NextResponse } from "next/server";
import { getMediaInfo } from "@/lib/downloader";
import { cleanupExpiredJobs } from "@/lib/download-store";
import { parseUrlPayload } from "@/lib/request-validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function classifyError(error) {
  const message = error?.message || "Unable to analyze this link.";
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
    const validation = parseUrlPayload(body?.url);

    if (!validation.ok) {
      return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
    }

    const media = await getMediaInfo(validation.url);

    return NextResponse.json({
      ok: true,
      media: {
        title: media.title,
        thumbnail: media.thumbnail,
        duration: media.duration,
        platform: validation.platform,
        qualities: media.qualities,
      },
    });
  } catch (error) {
    const normalized = classifyError(error);
    console.error("POST /api/info failed:", error);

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

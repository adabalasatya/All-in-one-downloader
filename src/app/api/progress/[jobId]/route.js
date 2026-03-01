import { NextResponse } from "next/server";
import { cleanupExpiredJobs, getJob } from "@/lib/download-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  cleanupExpiredJobs();

  const { jobId } = await params;
  const job = getJob(jobId);

  if (!job) {
    return NextResponse.json({ ok: false, error: "Job not found or expired." }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    job: {
      id: job.id,
      status: job.status,
      progress: job.progress || 0,
      platform: job.platform,
      mode: job.mode,
      quality: job.quality,
      title: job.title,
      thumbnail: job.thumbnail,
      error: job.error,
      fileName: job.fileName,
      downloadUrl: job.status === "completed" ? `/api/file/${job.id}` : null,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    },
  });
}

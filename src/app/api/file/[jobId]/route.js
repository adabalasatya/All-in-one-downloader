import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { cleanupExpiredJobs, getJob } from "@/lib/download-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function contentTypeFromExtension(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".mp4") return "video/mp4";
  if (extension === ".mp3") return "audio/mpeg";
  if (extension === ".m4a") return "audio/mp4";
  if (extension === ".webm") return "video/webm";
  return "application/octet-stream";
}

function toSafeAsciiFileName(fileName) {
  const normalized = String(fileName || "")
    .replace(/[\r\n]/g, " ")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
    .trim();

  const asciiOnly = normalized
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/["\\]/g, "")
    .trim();

  return asciiOnly || "download";
}

function buildContentDisposition(fileName) {
  const asciiName = toSafeAsciiFileName(fileName);
  const utf8Name = encodeURIComponent(String(fileName || asciiName))
    .replace(/['()]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/\*/g, "%2A");
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`;
}

export async function GET(_request, { params }) {
  cleanupExpiredJobs();

  const { jobId } = await params;
  const job = getJob(jobId);

  if (!job || job.status !== "completed" || !job.filePath) {
    return NextResponse.json({ ok: false, error: "Download file not available." }, { status: 404 });
  }

  if (!fs.existsSync(job.filePath)) {
    return NextResponse.json({ ok: false, error: "File has been cleaned up." }, { status: 410 });
  }

  const stream = fs.createReadStream(job.filePath);
  const webStream = Readable.toWeb(stream);
  const outputName = job.fileName || path.basename(job.filePath);
  const fileSize = fs.statSync(job.filePath).size;

  return new NextResponse(webStream, {
    headers: {
      "Content-Type": contentTypeFromExtension(job.filePath),
      "Content-Disposition": buildContentDisposition(outputName),
      "Content-Length": String(fileSize),
      "Cache-Control": "no-store",
    },
  });
}

import { handleMediaInspectOptions, handleMediaInspectPost } from "@/lib/media-inspect-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function OPTIONS(request: Request) {
  return handleMediaInspectOptions(request);
}

export function POST(request: Request) {
  return handleMediaInspectPost(request);
}

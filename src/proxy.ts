import type { NextRequest } from "next/server";
import { protectRequest } from "./lib/auth-gateway";

export function proxy(request: NextRequest) {
  return protectRequest(request);
}

// Cover APIs, RSC requests, media and public files; never exclude by file suffix.
export const config = { matcher: "/:path*" };

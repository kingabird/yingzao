import type { NextRequest } from "next/server";
import { AUTH_COOKIE, readAuthConfig, verifySessionToken } from "@/lib/auth";
import { authenticationRequired } from "@/lib/deployment";

export const dynamic = "force-dynamic";
export function GET(request: NextRequest) {
  const valid = !authenticationRequired() || verifySessionToken(request.cookies.get(AUTH_COOKIE)?.value, readAuthConfig());
  return Response.json(valid ? { authenticated: true } : { error: "请先登录映造", code: "authentication_required" }, { status: valid ? 200 : 401, headers: { "cache-control": "private, no-store" } });
}

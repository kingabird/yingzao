import type { NextRequest } from "next/server";
import { logoutResponse } from "@/lib/auth-http";

export const dynamic = "force-dynamic";
export function POST(request: NextRequest) { return logoutResponse(request); }

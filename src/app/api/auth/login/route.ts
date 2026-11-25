import type { NextRequest } from "next/server";
import { loginResponse } from "@/lib/auth-http";

export const dynamic = "force-dynamic";
export function POST(request: NextRequest) { return loginResponse(request); }

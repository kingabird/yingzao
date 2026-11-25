import { LocalRequestPolicyError } from "./local-request-policy";

export type ApiErrorBody = {
  error: string;
  code: string;
};

export function apiError(status: number, code: string, message: string, headers?: HeadersInit) {
  return Response.json({ error: message, code } satisfies ApiErrorBody, { status, headers });
}

export function localRequestErrorResponse(error: unknown, headers?: HeadersInit) {
  return error instanceof LocalRequestPolicyError
    ? apiError(error.status, error.code, error.message, headers)
    : undefined;
}

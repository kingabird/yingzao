import type { ApiErrorBody } from "./api-response";

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export type ApiRequestOptions = {
  fallbackMessage: string;
  fetcher?: typeof fetch;
};

function isApiErrorBody(value: unknown): value is Pick<ApiErrorBody, "error"> & Partial<Pick<ApiErrorBody, "code">> {
  return Boolean(
    value
      && typeof value === "object"
      && typeof (value as Partial<ApiErrorBody>).error === "string"
      && ((value as Partial<ApiErrorBody>).code === undefined || typeof (value as Partial<ApiErrorBody>).code === "string"),
  );
}

async function responseError(response: Response, fallbackMessage: string) {
  const payload = await response.json().catch(() => null) as unknown;
  return isApiErrorBody(payload)
    ? new ApiClientError(payload.error, response.status, payload.code || "request_failed")
    : new ApiClientError(fallbackMessage, response.status, "request_failed");
}

export async function requestJson<T>(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  { fallbackMessage, fetcher = fetch }: ApiRequestOptions,
) {
  const response = await fetcher(input, init);
  if (!response.ok) throw await responseError(response, fallbackMessage);
  return await response.json() as T;
}

export async function requestEmpty(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  { fallbackMessage, fetcher = fetch }: ApiRequestOptions,
) {
  const response = await fetcher(input, init);
  if (!response.ok) throw await responseError(response, fallbackMessage);
}

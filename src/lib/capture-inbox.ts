import type { CaptureOrganizationJob } from "./capture-organization-jobs";
import type { Capture } from "./captures";

export type CaptureInboxResponse = { captures: Capture[]; organizationJobs: CaptureOrganizationJob[]; formatImportJobs: CaptureOrganizationJob[] };

export function parseCaptureInboxResponse(value: unknown): CaptureInboxResponse {
  if (!value || typeof value !== "object" || !Array.isArray((value as { captures?: unknown }).captures)) {
    throw new Error("无法读取提示词采集箱");
  }
  const response = value as { captures: Capture[]; organizationJobs?: CaptureOrganizationJob[]; formatImportJobs?: CaptureOrganizationJob[] };
  const allJobs = Array.isArray(response.organizationJobs) ? response.organizationJobs : [];
  return {
    captures: response.captures,
    organizationJobs: allJobs.filter((job) => job.workflow !== "format-import"),
    formatImportJobs: Array.isArray(response.formatImportJobs) ? response.formatImportJobs : allJobs.filter((job) => job.workflow === "format-import"),
  };
}

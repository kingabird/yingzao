import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { saveRadarFeedback } from "@/lib/topic-radar";
import { RadarValidationError } from "@/lib/topic-radar-schema";

export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    return Response.json({ feedback: await saveRadarFeedback(await request.json()) });
  } catch (error) {
    return localRequestErrorResponse(error)
      ?? (error instanceof RadarValidationError || error instanceof SyntaxError
        ? apiError(400, "radar_validation", error.message)
        : apiError(500, "radar_feedback_failed", "标记未保存，请重试"));
  }
}

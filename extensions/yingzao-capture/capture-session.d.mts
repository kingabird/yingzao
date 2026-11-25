export type SelectionPayload = {
  rawText?: string;
  sourceUrl?: string;
  [key: string]: unknown;
};

export function applySelectionToSession<Session extends Record<string, unknown>, Payload extends SelectionPayload>(
  session: Session,
  payload: Payload,
): Omit<Session, "capture" | "pendingCapture" | "error"> & {
  capture?: Session extends { capture: infer Capture } ? Capture : unknown;
  pendingCapture?: Payload;
  error?: string;
};

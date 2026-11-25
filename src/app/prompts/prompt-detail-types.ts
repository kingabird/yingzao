import type { Dispatch, SetStateAction } from "react";
import type { Prompt, PromptInput } from "@/lib/prompts";
import type { PosePromptSeed } from "@/lib/prompt-client-state";

export type PromptDetailOptions = { promptId?: string; captureId?: string; combinationId?: string; combinationDraftId?: string; poseSeed?: PosePromptSeed };
export type PromptFeedback = { setMessage: Dispatch<SetStateAction<string>>; setError: Dispatch<SetStateAction<string>> };
export type PromptDocumentState = {
  selected: Prompt | null;
  draft: PromptInput;
  setSelected: Dispatch<SetStateAction<Prompt | null>>;
  setDraft: Dispatch<SetStateAction<PromptInput>>;
};
export type PromptConfirmationTarget = "prompt" | "source-image" | "generated-image" | "restore-source-text" | null;

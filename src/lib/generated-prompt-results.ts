import { rm } from "node:fs/promises";
import { dirname } from "node:path";
import { createMediaStorageKey, MediaStorageValidationError, mediaRootPath, resolveMediaStorageKey } from "./media-storage";

export function generatedPromptResultFilePath(promptId: string, fileName: string, root = mediaRootPath()) {
  return resolveMediaStorageKey(createMediaStorageKey("generated/prompts", promptId, fileName), root);
}

export async function deleteGeneratedPromptResultFile(promptId: string, fileName: string, root = mediaRootPath()) {
  await rm(generatedPromptResultFilePath(promptId, fileName, root), { force: true });
  return true;
}

export async function deleteGeneratedPromptFiles(promptId: string, root = mediaRootPath()) {
  try {
    const sentinel = generatedPromptResultFilePath(promptId, ".sentinel", root);
    await rm(dirname(sentinel), { recursive: true, force: true });
    return true;
  } catch (error) {
    if (error instanceof MediaStorageValidationError) return false;
    throw error;
  }
}

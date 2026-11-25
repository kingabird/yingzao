export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const runtime = globalThis as typeof globalThis & { __yingzaoPublicationCleanupStarted?: boolean };
  if (runtime.__yingzaoPublicationCleanupStarted) return;
  runtime.__yingzaoPublicationCleanupStarted = true;
  const { startPublicationCleanupScheduler } = await import("./lib/publication-cleanup");
  startPublicationCleanupScheduler();
}

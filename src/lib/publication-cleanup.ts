import { cleanupExpiredArticlePublications } from "./article-publications";
import { cleanupExpiredPosePublications } from "./pose-publications";

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

type TimerHandle = { unref?: () => void };
type CleanupSchedulerOptions = {
  cleanup?: () => Promise<unknown>;
  schedule?: (callback: () => void, milliseconds: number) => TimerHandle;
};

export async function cleanupExpiredPublicationSnapshots() {
  const [articles, poses] = await Promise.all([
    cleanupExpiredArticlePublications(),
    cleanupExpiredPosePublications(),
  ]);
  return { articles: articles.removed, poses: poses.removed };
}

export function startPublicationCleanupScheduler(options: CleanupSchedulerOptions = {}) {
  const cleanup = options.cleanup || cleanupExpiredPublicationSnapshots;
  const run = async () => {
    try {
      const result = await cleanup();
      if (result && typeof result === "object" && "articles" in result && "poses" in result) {
        const counts = result as { articles: number; poses: number };
        if (counts.articles || counts.poses) {
          console.info(`[发布快照清理] 文章 ${counts.articles} 条，动作 ${counts.poses} 条`);
        }
      }
    } catch (error) {
      console.error("[发布快照清理] 执行失败", error);
    }
  };
  const initialRun = run();
  const schedule = options.schedule || ((callback, milliseconds) => setInterval(callback, milliseconds));
  const timer = schedule(() => { void run(); }, CLEANUP_INTERVAL_MS);
  timer.unref?.();
  return { initialRun };
}

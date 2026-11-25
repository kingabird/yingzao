import { realpath, unlink } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { removeVideoProjectLinksFromDigitalAssets } from "./digital-asset-links";
import { mediaRootPath } from "./media-storage";
import { removeVideoProjectLinksFromPrompts } from "./prompts";
import {
  legacyVideoProjectFramePath,
  legacyVideoProjectOutputPath,
  videoProjectDocumentImagePath,
  videoProjectFramePath,
  videoProjectOutputPath,
} from "./video-project-media";
import { finishVideoProjectDeletion, markVideoProjectForDeletion } from "./video-project-repository";
import type { VideoProject } from "./video-project-schema";

export class VideoProjectCleanupError extends Error {}

function projectMediaFiles(project: VideoProject, root: string) {
  const paths = new Set<string>();
  for (const version of project.versions || []) {
    for (const shot of version.shots) {
      for (const frame of shot.frames) {
        paths.add(videoProjectFramePath(project.id, frame.file.fileName, root, frame.storageVersionId));
        paths.add(legacyVideoProjectFramePath(project.id, frame.file.fileName, root, frame.storageVersionId));
      }
    }
    if (version.outputVideo) {
      const { file, storageVersionId } = version.outputVideo;
      paths.add(videoProjectOutputPath(project.id, file.fileName, root, storageVersionId));
      paths.add(legacyVideoProjectOutputPath(project.id, file.fileName, root, storageVersionId));
    }
  }
  for (const document of project.documents || []) {
    for (const image of document.images) {
      paths.add(videoProjectDocumentImagePath(project.id, document.id, image.file.fileName, root));
    }
  }
  return paths;
}

async function removeProjectMedia(project: VideoProject, root: string) {
  const files = projectMediaFiles(project, root);
  if (!files.size) return;
  const resolvedRoot = await realpath(root).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  if (!resolvedRoot) return;

  for (const file of files) {
    try {
      const parent = dirname(file);
      if (await realpath(parent) !== join(resolvedRoot, relative(root, parent))) {
        throw new Error("视频项目媒体目录包含符号链接");
      }
      await unlink(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

export async function deleteVideoProject(
  id: string,
  options: { storagePath?: string; mediaRoot?: string; promptsPath?: string; digitalAssetsPath?: string } = {},
) {
  if (!await markVideoProjectForDeletion(id, options.storagePath)) return;
  try {
    await finishVideoProjectDeletion(id, async (project) => {
      await removeProjectMedia(project, options.mediaRoot || mediaRootPath());
      await removeVideoProjectLinksFromPrompts(project.id, { storagePath: options.promptsPath });
      await removeVideoProjectLinksFromDigitalAssets(project.id, { storagePath: options.digitalAssetsPath });
    }, options.storagePath);
  } catch (cause) {
    throw new VideoProjectCleanupError("项目清理未完成，请重试删除。", { cause });
  }
}

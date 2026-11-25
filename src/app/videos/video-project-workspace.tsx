"use client";

import type { VideoProject } from "@/lib/video-projects";
import type { VideoDigitalAssetAssociationOption, VideoPromptAssociationOption, VideoRelatedDigitalAsset, VideoRelatedPrompt } from "@/lib/video-project-associations";
import { useVideoProjectEditor } from "./use-video-project-editor";
import VideoProjectWorkspaceView from "./video-project-workspace-view";

export default function VideoProjectWorkspace({ initialProject, relatedPrompts, relatedAssets, promptOptions, assetOptions }: { initialProject: VideoProject; relatedPrompts: VideoRelatedPrompt[]; relatedAssets: VideoRelatedDigitalAsset[]; promptOptions: VideoPromptAssociationOption[]; assetOptions: VideoDigitalAssetAssociationOption[] }) {
  const controller = useVideoProjectEditor({ initialProject, relatedPrompts, relatedAssets, promptOptions, assetOptions });
  return <VideoProjectWorkspaceView controller={controller} />;
}

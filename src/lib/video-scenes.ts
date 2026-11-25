import type { VideoScene, VideoShot } from "./video-projects";

export function groupVideoShotsByScene<T extends Pick<VideoShot, "sceneId" | "order">>(scenes: VideoScene[], shots: T[]) {
  return [...scenes]
    .sort((left, right) => left.order - right.order)
    .map((scene) => ({
      scene,
      shots: shots.filter((shot) => shot.sceneId === scene.id).sort((left, right) => left.order - right.order),
    }));
}

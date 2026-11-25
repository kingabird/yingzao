import type { VideoProject, VideoShot } from "./video-projects";

export type VideoShotDraft = {
  insertionIndex: number;
  isNew: boolean;
  shot: VideoShot;
};

/** Returns the project payload to persist without mutating the displayed draft. */
export function applyVideoShotDraft(project: VideoProject, draft: VideoShotDraft): VideoProject {
  const shots = draft.isNew
    ? [...project.shots.slice(0, Math.max(0, Math.min(draft.insertionIndex, project.shots.length))), draft.shot, ...project.shots.slice(Math.max(0, Math.min(draft.insertionIndex, project.shots.length)))]
    : project.shots.map((shot) => shot.id === draft.shot.id ? draft.shot : shot);
  return { ...project, shots: shots.map((shot, index) => ({ ...shot, order: index + 1 })) };
}

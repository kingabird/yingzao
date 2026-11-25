import { readVideoProjects } from "@/lib/video-projects";
import VideoProjectsClient from "./video-projects-client";
import "./videos.css";

export const dynamic = "force-dynamic";

export default async function VideosPage() {
  return <VideoProjectsClient initialProjects={await readVideoProjects(undefined, { includeDeleting: true })} />;
}

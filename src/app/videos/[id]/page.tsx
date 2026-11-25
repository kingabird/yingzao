import { notFound } from "next/navigation";
import { listPromptPreviewAssets } from "@/lib/assets";
import { DIGITAL_ASSET_KIND_LABELS, listDigitalAssets } from "@/lib/digital-assets";
import { referenceCategoryLabel } from "@/lib/digital-asset-schema";
import { readPromptLibrary } from "@/lib/prompts";
import { collectVideoProjectAssociations, createVideoPromptAssociationOption, type VideoDigitalAssetAssociationOption } from "@/lib/video-project-associations";
import { getVideoProject } from "@/lib/video-projects";
import VideoProjectWorkspace from "../video-project-workspace";
import "../videos.css";

export const dynamic = "force-dynamic";

export default async function VideoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ version?: string | string[] }> }) {
  const { id } = await params;
  const { version } = await searchParams;
  const selectedVersionId = typeof version === "string" ? version : undefined;
  const project = await getVideoProject(id, undefined, selectedVersionId);
  if (!project) notFound();
  const [promptLibrary, digitalAssets] = await Promise.all([readPromptLibrary(), listDigitalAssets()]);
  const related = collectVideoProjectAssociations(project, promptLibrary.prompts, digitalAssets);
  const previewAssets = await listPromptPreviewAssets(promptLibrary.prompts.map((prompt) => prompt.id));
  const promptOptions = promptLibrary.prompts.map((prompt) => createVideoPromptAssociationOption(prompt, previewAssets[prompt.id]));
  const assetOptions: VideoDigitalAssetAssociationOption[] = digitalAssets.filter((asset) => asset.status === "active").map((asset) => {
    const link = asset.videoProjectLinks.find((item) => item.targetId === project.id);
    return {
      id: asset.id,
      href: asset.href,
      name: asset.name,
      kind: DIGITAL_ASSET_KIND_LABELS[asset.kind],
      status: asset.status,
      revision: asset.revision,
      references: asset.references.map((reference) => ({
        id: reference.id,
        label: reference.label,
        category: referenceCategoryLabel(asset.kind, reference.role),
        url: `/api/digital-assets/${asset.id}/references/${reference.id}/file`,
      })),
      ...(link ? { link: { role: link.role, note: link.note, referenceIds: link.referenceIds } } : {}),
    };
  });
  return <VideoProjectWorkspace initialProject={project} relatedPrompts={related.prompts} relatedAssets={related.assets} promptOptions={promptOptions} assetOptions={assetOptions} />;
}

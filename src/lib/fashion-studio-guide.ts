import { extname, resolve, sep } from "node:path";

const defaultGuideRoot = resolve(process.cwd(), "..", "..", "design", "image", "fashion-studio-field-guide");

export function fashionStudioGuideRoot() {
  return resolve(process.env.YINGZAO_FASHION_STUDIO_GUIDE_DIR || defaultGuideRoot);
}

export function resolveFashionStudioGuideAsset(asset: string[] | undefined, root = fashionStudioGuideRoot()) {
  const segments = asset?.length ? asset : ["index.html"];
  if (segments.some((segment) => !segment || segment === "." || segment === ".." || segment.includes("/") || segment.includes("\\") || segment.includes("\0"))) {
    throw new Error("Invalid fashion studio guide asset path");
  }

  const normalizedRoot = resolve(root);
  const filePath = resolve(normalizedRoot, ...segments);
  if (filePath !== normalizedRoot && !filePath.startsWith(`${normalizedRoot}${sep}`)) {
    throw new Error("Fashion studio guide asset escaped its root");
  }
  return filePath;
}

export function fashionStudioGuideContentType(filePath: string) {
  const contentTypes: Record<string, string> = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
  };
  return contentTypes[extname(filePath).toLowerCase()] || "application/octet-stream";
}

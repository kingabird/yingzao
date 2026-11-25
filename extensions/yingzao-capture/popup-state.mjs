export function mediaItemKey(kind, url) {
  return `${kind}:${url}`;
}

export function visibleMedia(session) {
  const imageLimit = Number.isInteger(session?.imageLimit) && session.imageLimit > 0 ? session.imageLimit : 4;
  const images = Array.isArray(session?.images) ? session.images.slice(0, imageLimit) : [];
  const groups = Array.isArray(session?.videoGroups) ? session.videoGroups : [];
  return { images, videoGroups: session?.expandedVideos ? groups : groups.slice(0, 3) };
}

export function nextImageLimit(session, pageSize = 4) {
  const total = Array.isArray(session?.images) ? session.images.length : 0;
  const current = Number.isInteger(session?.imageLimit) && session.imageLimit > 0 ? session.imageLimit : pageSize;
  return Math.min(total, current + pageSize);
}

export function reducePopupDownloads(state, action) {
  return { ...state, [action.key]: { ...(state[action.key] || {}), status: action.status, ...(action.assetId ? { assetId: action.assetId } : {}), error: action.error || "" } };
}

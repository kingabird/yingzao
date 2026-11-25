import { parseRadarBatch, type RadarBatch } from "./topic-radar-schema";
import type { XhsSnapshot, XhsState } from "./topic-radar-xhs";

// Legacy snapshots can only be grouped by the recorded observation instant.
// Link revisions retain that instant; never merge different runs by query alone.
const batchId = (snapshot: XhsSnapshot) => snapshot.batchId ?? `legacy-${new Date(snapshot.observedAt).toISOString().replace(/\D/g, "")}`;

export function xhsBatchIds(state: XhsState) {
  return [...new Set(state.snapshots.map(batchId))];
}

export function xhsRadarBatch(state: XhsState, id: string): RadarBatch {
  const snapshots = state.snapshots.filter((snapshot) => batchId(snapshot) === id);
  if (!snapshots.length) throw new Error("找不到指定的采集批次");
  const latest = [...new Map(snapshots.map((snapshot) => [snapshot.query, snapshot])).values()];
  return parseRadarBatch({ id, source: "小红书", queries: latest.map((snapshot) => ({
    keyword: snapshot.query, observedAt: snapshot.observedAt, sort: null, period: null, status: "completed",
    samples: snapshot.rows.map((row) => ({ id: row.id, title: row.title, url: row.url, author: row.author, likes: row.likes, publishedAt: row.publishedText,
      review: { level: row.linkVerifiedAt ? "link" : "card", checkedAt: row.linkVerifiedAt ?? snapshot.observedAt, note: row.linkVerifiedAt ? "曾打开来源链接并核对笔记身份；未记录图片与正文的完整审核。" : "仅依据搜索页卡片，未核对图片与正文。" },
    })),
  })) });
}

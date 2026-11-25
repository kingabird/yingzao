# 动作图文发布

- 动作发布只从 `active` 动作发起，并至少选择一个 JPEG、PNG 或 WebP 视觉版本；默认选中主要参考。
- 每次发起都把动作名称、说明、标签和所选图片复制为独立快照，保存于 `pose-publications.json` 与 `data/media/generated/pose-publications/`；不得改写动作原图或元数据。
- 发布快照按 `updatedAt` 保留 72 小时；严格超过 72 小时后，服务启动时及此后每 24 小时自动删除快照记录和任务专属图片副本。清理不得删除动作记录或 `data/media/pose-assets/` 下的原图。
- 小红书和抖音的快照与授权令牌相互隔离。扩展只打开页面、上传图片并填充标题/正文到待确认状态，不得点击最终发布按钮。
- 验证至少运行 `npm run test:poses`；改动接口或页面后再运行 `npm run typecheck`、`npm run lint`、`npm run build`。

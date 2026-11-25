# 普通来源素材存储与关联

本规范适用于网页采集与提示词详情页上传的普通参考素材，包括图片和视频。普通来源素材与生成结果、数字资产保持独立生命周期。

## 存储契约

- 索引统一位于 `data/source-assets.json`；来源由 `captureId`、`sourceUrl`、`sourcePageUrl` 等字段记录，不按来源拆分文件库。
- 已关联提示词的图片和视频统一存入 `data/media/source-assets/<promptId>/`。
- 尚未关联提示词的网页采集统一存入 `data/media/source-assets/_inbox/`。
- 文件名使用素材 ID 与受控扩展名；索引只记录 `localFileName`，不写绝对路径或浏览器 URL。
- 浏览器通过 `/api/assets/<assetId>/file` 读取，不能直接暴露运行数据目录。
- 旧的 `data/media/source-assets/<assetId>/` 目录仅用于兼容读取和迁移恢复；所有新写入使用提示词目录或 `_inbox`。

## 仓储保护

- 索引复用共享 JSON 仓储的跨进程锁、原子替换、写入前备份和损坏恢复；媒体操作与提交在同一锁内完成。
- 旧版索引读取保持原始字节不变，首次成功写入才添加 schema 元数据并保留旧文件备份。缺失索引的读取仍初始化空库。
- JSON 备份不包含媒体，不用于撤销已完成的文件删除。

## 写入与关联

1. 提示词内手动上传参考图时，先把文件写入该提示词目录的唯一待发布文件，原子发布后再写索引；索引失败时删除新文件。
2. 网页采集任务创建时可有或没有 `promptId`。下载开始时重新读取素材记录，以最新关联决定提示词目录或 `_inbox`。
3. 关联、改关联或取消关联时，在来源素材索引锁内先移动已存在的本地文件，再原子写索引。
4. 如果后续移动或索引写入失败，按相反顺序把已经移动的文件放回原位置，并报告失败；不得留下磁盘位置和索引关联不一致的半完成状态。
5. 关联只改变普通来源素材的归属，不把素材写入提示词 `results`，也不自动复制为数字资产。

## 删除

- 删除素材时，在同一个仓储锁内先将新目录文件、旧目录兼容副本和任务目录改名暂存，再提交索引删除，最后清理暂存副本。暂存或索引提交失败时逆序恢复原路径；索引已成功提交后，清理失败不得把无索引的文件恢复为正式素材。
- 只删除明确关联的文件；清理目录使用非递归 `rmdir`，且仅在目录为空时成功。
- 不得递归删除提示词素材目录，因为同一目录可能包含其他图片或视频。
- 删除来源素材不影响正式生成结果或已经显式复制出的数字资产。

## 迁移与校验

1. 迁移前必须在沙箱外停止映造服务，先运行 `npm run migrate:source-asset-folders -- --dry-run` 检查复制、已存在和缺失数量。
2. 运行 `npm run migrate:source-asset-folders`。脚本从旧目录复制到提示词目录或 `_inbox`，通过待发布文件、大小和 SHA-256 校验后原子发布。
3. 迁移清单写入 `.runtime/source-asset-folder-migrations/<runId>/manifest.json`，记录源、目标、大小、校验和、缺失项和执行结果。
4. 运行 `npm run verify:source-asset-folders`，必须得到 `ok: true` 才能继续运行时验收。
5. 迁移不改写 `data/source-assets.json`，不删除旧目录。清理旧目录是单独的破坏性操作，必须在明确确认后执行。
6. 完成自动化验证后，按根规则在沙箱外重启服务，并抽查已关联图片、已关联视频和 `_inbox` 素材接口。

## 最低验证范围

- `npm run test:assets`
- `node --import tsx --test src/lib/source-asset-repository.test.ts`
- `npm run test:media-downloader`
- `npm run test:capture-import`
- `npm run test:prompt-assets`
- `npx tsx --test src/lib/prompt-image-reveal.test.ts`
- `npx tsx --test src/lib/source-asset-folder-migration.test.ts`
- `npm run lint`
- `npm run build`

报告时分别说明代码测试、迁移清单校验、运行时 API 抽查和旧目录保留状态，不把其中一项替代为完整验收。

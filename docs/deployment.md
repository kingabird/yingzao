# 自托管部署

以下域名、IP 和目录仅为示例，请替换为自己的配置；不包含任何可用账号或登录缓存。


Nginx 提供 HTTPS，Node.js 在回环地址运行，由 systemd 管理；模板见 deploy/。

## 目录与配置

- `/opt/yingzao/releases/20261010`：首次部署的源代码、依赖和生产构建。
- `/opt/yingzao/current`：当前版本符号链接。
- `/var/lib/yingzao/data`：独立云端资料库，通过当前版本的 `data` 符号链接访问。
- `/var/lib/yingzao/runtime`：下载任务等运行文件，通过 `.runtime` 符号链接访问。
- `/var/lib/yingzao/snapshots/deploy-20261010`：上线前的完整资料快照及 SHA-256 清单。
- `/var/lib/yingzao/fashion-studio-field-guide`：穿搭资料页及其图片。
- `/etc/yingzao/yingzao.env`：私有配置，权限 600。云端沿用首次部署时配置的账号密码，会话密钥独立。
- `/var/lib/yingzao/.codex/auth.json`：经用户授权复用的 Codex 登录缓存，权限 600，服务用户拥有；不进入代码、资料快照或扩展包。



部署模板位于 `deploy/`。服务使用独立 `yingzao` 用户，V8 堆上限 384 MiB，进程组内存高水位 640 MiB、硬上限 768 MiB；这些配置是保护上限，不代表正常占用。

## 更新与回退

将代码放进新的 release 目录，安装锁定依赖，然后构建：

```sh
npm ci --no-audit --no-fund
YINGZAO_DEPLOYMENT_TARGET=server NODE_OPTIONS=--max-old-space-size=640 NEXT_TELEMETRY_DISABLED=1 npm run build -- --webpack
```

新版本连接同一 `data` 和 `.runtime` 目录，并确保 `.next` 可由服务用户写入。切换 `/opt/yingzao/current` 后，执行 `systemctl restart yingzao`，检查 HTTPS 登录页与受影响功能。更新代码不重新复制 Mac 的资料库。

失败时把 `current` 切回上一个已验证 release，再重启服务；不要覆盖云端资料库。首次上线没有旧版本时可停用 `yingzao`，恢复 `deploy/nginx-http.conf` 并 reload Nginx；Mac 服务与原始资料不受影响。所有启动或重启均须通过沙箱外执行权限运行。

```sh
systemctl status yingzao nginx
journalctl -u yingzao -n 80 --no-pager
nginx -t
```


复用登录缓存的方法参考 [OpenAI 官方认证文档](https://developers.openai.com/codex/auth#fallback-authenticate-locally-and-copy-your-auth-cache)。登录令牌刷新可能使两端复制的缓存不再一致；若云端报告认证失败，按该文档重新授权或同步缓存，不把登录文件提交到仓库。

## 映造助手与验证

映造助手 0.10.0 支持“本机 / 云端 · studio.example.org”选择。更新扩展后，在同一个 Chrome 配置中登录所选网站，再采集或交接图文；切换位置会清除旧位置的临时采集 ID，保留原网页文本和图片预览，须重新保存。云端失败不会回退写入本机。

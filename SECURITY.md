# 安全与运行边界

- 首发的 `local` 模式只供本机访问，无需登录。支持的启动命令限制在回环地址，默认 `127.0.0.1`。请保持本机访问，避免通过隧道、端口转发或反向代理对外暴露。
- `data/`、`.runtime/`、环境配置和 Codex 登录缓存应保存在本机并排除在提交之外。
- Codex 整理会把用户主动提交的整理内容交给所配置的 Codex CLI。账号和调用额度由使用者管理。

## 报告漏洞

请通过 GitHub 仓库的 **Security → Advisories → Report a vulnerability** 私密提交。报告可附受影响的版本、影响范围和经过脱敏的复现步骤。密码、令牌、真实资料和完整可利用细节请留在私密渠道。

维护者可在发布公开仓库时开启 [GitHub 私密漏洞报告](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository)。若入口暂未出现，可先在 Issue 中询问私密联系方式，省略漏洞细节。

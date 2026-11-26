# 本机部署

首发支持在本机运行映造。按 [快速开始](../README.md#本地运行) 克隆仓库、复制 `.env.example` 并安装依赖。`.env.local` 的默认部署目标为 `local`，服务监听 `127.0.0.1:3000`。

首次启动在 `data/` 不存在时载入[默认示例](../README.md#默认示例)。已有资料库不变；空库安装请先设置 `YINGZAO_SAMPLE_DATA=0`。

## 生产构建

结束占用 3000 端口的开发服务，在仓库根目录执行：

```sh
npm run build
npm run start
```

访问 [http://127.0.0.1:3000](http://127.0.0.1:3000)，可直接打开工作台。开发和生产服务共享当前目录的资料，同一份资料应只由一个运行中的映造服务使用。

## 后台运行

前台服务停止后，可以运行以下命令：

```sh
npm run start:bg
npm run status
npm run restart
npm run stop
```

后台进程记录和启动日志在 `.runtime/`。如需调整监听端口，设置 `YINGZAO_PORT`。随附的 Chrome 扩展连接本机 3000 端口。Codex 整理使用服务进程的环境，请从常规本机终端启动。

## 数据与更新

`data/` 保存本机记录和媒体，`.runtime/` 保存运行日志与任务产物，`.env.local` 保存部署设置。更新前先停服并按 [资料库备份说明](../README.md#资料库性能与恢复) 备份。更新 Git 克隆后，重新执行 `npm ci` 和 `npm run build`，再启动服务。

`local` 模式无需登录，应保持在回环地址使用。远程自托管不在首发支持范围，`deploy/` 中保留了服务器模式的开发模板。

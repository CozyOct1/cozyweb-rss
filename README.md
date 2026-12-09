# CozyWeb RSS

CozyWeb 的订阅阅读站。你可以集中阅读 RSS 和 Atom 订阅，在 Miniflux 中收藏文章，再把当天的收藏整理成一篇 Typecho 阅读日记。

[![上游 Miniflux 2.3.5](https://img.shields.io/badge/Miniflux-2.3.5-216869)](https://github.com/miniflux/v2/releases/tag/2.3.5) · [打开订阅站](https://rss.cozyweb.cloud/)

## 使用阅读日记

登录订阅站后收藏文章，在 Miniflux 顶部菜单中点 **发布**。发布服务会按上海时区收集当天的收藏，按订阅来源分组，并返回博客文章地址。同一天再次点击时，会返回已有文章。

## 部署

CozyWeb 使用 Docker Compose 运行 Miniflux 和 PostgreSQL，由 Caddy 转发站点请求。阅读日记另由一个 Python 服务发布，依赖 Miniflux 收藏记录和 Typecho 数据库。准备 Docker Compose 后，可以先检查仓库里的 Compose 文件。

```bash
docker compose -f cozyweb/compose.yaml config --quiet
```

部署时按说明配置持久化目录和 PostgreSQL 凭据。阅读日记的数据库触发器、菜单脚本、systemd 单元和反代示例也在同一目录中。[部署与集成说明](cozyweb/README.md)

## 上游与许可证

订阅阅读器来自 [Miniflux](https://github.com/miniflux/v2)。CozyWeb 的站点配置和阅读日记集成位于 `cozyweb/`。Miniflux 安装、API 和客户端使用说明见上游文档。[上游 README](README.upstream.md) · [Miniflux 文档](https://miniflux.app/docs/) · [Apache-2.0 许可证](LICENSE)

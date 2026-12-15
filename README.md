# CozyWeb RSS

CozyWeb 的订阅阅读站，使用 Miniflux 集中阅读 RSS 和 Atom 订阅，并把当天收藏的文章整理成 Typecho 阅读日记。

[访问站点](https://rss.cozyweb.cloud/) · [部署说明](cozyweb/README.md)

## 功能

| 功能 | 说明 |
| --- | --- |
| 订阅阅读 | 基于 Miniflux 2.3.5 抓取、分类和管理 RSS / Atom 订阅 |
| 收藏触发 | `reading-diary/star_events.sql` 从安装起记录文章收藏时间 |
| 阅读日记 | Miniflux 顶部菜单「发布」将当天收藏按订阅来源分组，生成博客文章 |
| 幂等发布 | 按上海时区确定日期，同一天重复点击返回同一篇博客文章地址 |

## 快速开始

使用 Miniflux 账号登录站点，添加订阅源。在阅读列表里打开并收藏一篇文章，即可在收藏列表里找到它。

## 发布阅读日记

使用发布器允许的 Miniflux 账号登录，当天收藏至少一篇文章后，在顶部菜单点击 **发布**。服务按上海时区确定日期，将当天仍保留的收藏按订阅来源分组，并返回博客文章地址。

## 部署与维护

使用 Docker Compose 运行 Miniflux 和 PostgreSQL，并由 Caddy 转发请求。部署前按 [部署说明](cozyweb/README.md) 准备持久化目录和 PostgreSQL 凭据。可以在仓库根目录检查 Compose 配置。

```bash
docker compose -f cozyweb/compose.yaml config --quiet
```

| 配置项 | 位置 / 值 |
| --- | --- |
| Compose 文件 | `/opt/homelab/compose/miniflux/compose.yaml` |
| PostgreSQL 数据 | `/opt/homelab/data/miniflux/postgres`，属主 UID/GID 70 |
| 数据库密码与连接串 | `/opt/homelab/secrets/miniflux/db_password`、`database_url` |
| Caddy 网络 | `miniflux_frontend` |
| 发布服务上游 | Caddy 环境变量 `COZYWEB_READING_DIARY_UPSTREAM` |

启用阅读日记时，先部署 Miniflux 的收藏触发器和菜单脚本，再接入 Python 发布服务和 Caddy 转发。触发器从安装起记录收藏时间。发布服务还需要 Typecho 数据库、现有作者和阅读日记分类。

## 项目结构

| 路径 | 用途 |
| --- | --- |
| `cozyweb/` | 站点 Compose、Caddy 示例与部署说明 |
| `cozyweb/reading-diary/` | 收藏触发器、Miniflux 菜单按钮与 Typecho 发布服务 |
| `client/`、`internal/`、`main.go` | Miniflux 上游 Go 源码与客户端库 |

## 上游与许可

订阅阅读器基于 [Miniflux 2.3.5](https://github.com/miniflux/v2/releases/tag/2.3.5)。CozyWeb 的站点配置和阅读日记集成位于 `cozyweb/`。[上游 README](README.upstream.md) · [Miniflux 文档](https://miniflux.app/docs/) · 本项目沿用 Apache-2.0 许可证，见 [LICENSE](LICENSE)。

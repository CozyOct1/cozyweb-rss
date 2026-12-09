# CozyWeb RSS

[rss.cozyweb.cloud](https://rss.cozyweb.cloud/) 运行 Miniflux 2.3.5。阅读日记功能可以把当天收藏的文章发布到 [CozyWeb 博客](https://cozyweb.cloud/)。

## 部署结构

- `compose.yaml` 定义 Miniflux 和 PostgreSQL，镜像固定到生产所用的摘要。Caddy 加入 `miniflux_frontend` 网络，按 `Caddyfile.example` 转发。
- `reading-diary/` 含收藏时间记录、Miniflux 菜单按钮和 Typecho 发布服务。

## 配置

1. 将 Compose 文件安装到 `/opt/homelab/compose/miniflux/compose.yaml`。准备 PostgreSQL 数据目录 `/opt/homelab/data/miniflux/postgres`，属主为 UID/GID 70。
2. 在宿主机的 `/opt/homelab/secrets/miniflux/` 创建 `db_password` 和 `database_url`。两个文件须分别可由容器内 UID 70 和 UID 65534 读取。数据库连接串使用容器主机名 `miniflux-db` 与数据库名 `miniflux`。
3. 启动 Compose。在 Caddy 中加载站点配置。若启用阅读日记，将 Caddy 的 `COZYWEB_READING_DIARY_UPSTREAM` 设置为可从 Caddy 容器访问的发布服务地址。仅部署 Miniflux 时，站点内保留转发到 `miniflux:8080` 的规则即可。
4. PostgreSQL 迁移完成后，仅在首次安装时执行 `reading-diary/star_events.sql`。此后新增收藏会记录时间。
5. 将 `publisher.py` 部署到 systemd 单元指定的位置，并通过 Miniflux 的自定义 JavaScript 设置加载 `miniflux-button.js`。发布器沿用现有部署的账户、Typecho 分类 `reading-diary`、数据库路径和内网监听设置。迁移到其他服务器时，请先核对这些值。

发布菜单使用当前 Miniflux 会话。发布器按上海时区整理当天收藏，同一天再次请求时返回已有文章地址。

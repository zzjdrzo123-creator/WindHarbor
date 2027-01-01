# 商队牌 · 在自己的服务器开一桌

如果双方访问现有网址都正常，直接在线玩即可。如果首页或联机服务返回 403，可选择一台两地网络都能访问的服务器。以下配置会运行同一份游戏和房间服务，不依赖原来的在线站点。需要自备主机、域名和相应托管权限，实际可达性和费用由所选服务决定。

## 已有域名和 Docker Compose

1. 在服务器上放置完整源码，进入含有 `compose.yaml` 的目录。安装支持 Compose 的 Docker。确保服务器能拉取 Node 和 Caddy 的官方容器镜像。
2. 将一个专用域名指向这台服务器。检查已有的 A 和 AAAA 记录是否都能到达同一台机器，并为网页服务预留 80 和 443 端口。如果已经有站点占用这两个端口，请按下一节接入现有网关。
3. 在项目根目录建立 `.env`。只写一行 `CARAVAN_DOMAIN=game.example.com`，把示例域名改成自己的域名，不加协议、端口或路径。
4. 在同一目录验证配置，再启动游戏与 HTTPS 网关。

```sh
docker compose -f compose.yaml -f compose.https.yaml config --quiet
docker compose -f compose.yaml -f compose.https.yaml up -d --build
docker compose -f compose.yaml -f compose.https.yaml ps
```

等游戏健康检查通过后，Caddy 会按[自动 HTTPS 的要求](https://caddyserver.com/docs/automatic-https)尝试签发并续期证书。首次启动需要等待域名生效和证书签发。排查时可用 `docker compose -f compose.yaml -f compose.https.yaml logs --tail 80 web`。

## 已有 HTTPS 网关

只运行 `docker compose up -d --build`。游戏在服务器的 `127.0.0.1:8787` 提供服务。让已有网关把一个独立域名的所有路径都代理到这个地址，保留 POST、JSON 请求体、席位请求头和音频的 Range 请求。不要缓存 `/api/` 下的响应，避免记录请求头或请求体。

也可直接使用 Node.js 22.13 或更新版本运行 `npm start`。这个方式默认监听回环地址，数据库路径为 `.data/rooms.sqlite`。不要把源码根目录、数据库或 Git 元数据设成能够直接下载的静态目录。

## 两个玩家怎样验收

- 双方各自打开新域名首页和 `/api/health`，前者应显示「商队牌」，后者应返回 `{"ok":true,"protocol":4}`。
- 一人从新域名建房，邀请链接应自动带上该域名。另一人用不同设备或独立浏览器存储打开链接，加入后核对双方开局牌组，各自点「准备好了」，再各出一手。刷新后应能回到同一席位。
- 两台服务器的房间相互独立。换站需新建房间，旧站的邀请链接继续指向旧站。自组牌组可用「我的牌组 → 牌组码」转移。单机存档和已入座的凭据不会跨域迁移。

## 保留数据与更新

容器版把牌局存入 `rooms` 卷，网关把证书存入独立卷。更新源码后用最初启动时的同一组 Compose 文件重新执行 `up -d --build`，保持项目名不变。备份前可先用相同参数执行 `stop`，暂停写入后备份数据卷，再用 `start` 启动。不要删除数据卷。房间仍按游戏规则在 24 小时没有有效操作后过期。

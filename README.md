# 星枢工坊 · 网页版（XingShu-Web）

<p>
  <img src="https://img.shields.io/badge/Frontend-React%2019%20%7C%20TypeScript-blue.svg" alt="React 19 | TypeScript" />
  <img src="https://img.shields.io/badge/Build-Vite%206-646cff.svg" alt="Vite 6" />
  <img src="https://img.shields.io/badge/Spine-Player%204.3-ff6a00.svg" alt="Spine Player" />
  <a href="https://github.com/Breezecaresses/AstralParty-XingShu"><img src="https://img.shields.io/badge/Project-AstralParty--XingShu-lightgrey.svg" alt="AstralParty-XingShu" /></a>
</p>

**星枢工坊 · 网页版**是 [AstralParty-XingShu（星枢）](https://github.com/Breezecaresses/AstralParty-XingShu) 的在线网页端，提供「网页网关与开房控制台」和「网页实时对局棋盘」两个页面。它同时是 Java 网关 `XingShu-WebServe` 的静态前端：构建产物默认以 `/app/` 为 base 挂载在网关下。

> 在线网页版：<https://astralparty-xingshu.lanxichaxu.cn/xingshu-hub/>（主仓库发布大厅，含工坊、图鉴与回放分析）
> 反馈与交流：QQ 群 `1080908767` ｜ [Discord](https://discord.gg/dxVS6ZF393)

---

## 功能页面

| 页面 | 入口 | 源码 | 说明 |
| --- | --- | --- | --- |
| **网页网关与开房控制台** | `index.html`（`/` 或 `/app/`） | `src/gateMain.tsx` → `src/pages/GatePage.tsx` | 星枢授权免密上线、账号与会话状态、模式 / 地图选择、建房（难度、思考时间、游戏速度、升级方案、密码、房名、跳过剧情）、大厅房间列表与加入房间 |
| **网页实时对局棋盘** | `play.html`（`/play.html` 或 `/app/play`） | `src/playMain.tsx` → `src/pages/PlayPage.tsx` | 棋盘与角色 / 怪物展示、手牌 Dock、可视化目标选择器、战斗演出、商店、遗物竞拍、待处理操作与房间阶段面板、背景音乐与音效；支持 `?mode=preview&scene=Map_023` 预览与 `?hero=` 调试 |

两个页面通过 `src/shared/links.ts` 互相跳转，兼容 `/app/` 子路径与站点根目录两种部署形态。

## 文档

- [docs/USAGE.md](docs/USAGE.md)：**详细使用文档** —— 获取并绑定 AuthToken、网关开房 / 查房 / 加房、房间阶段面板、对局操作（主圆钮、快捷动作条、手牌与技能、移动与方向、战斗、遗物竞拍、商店、待处理面板）、预览模式与试玩、AI 协议调试页、`console/` 协议版控制台、常见问题 FAQ 与速查表。
- [docs/API.md](docs/API.md)：**接口文档** —— 服务发现、路径双形态、鉴权与错误格式、全部 HTTP / SSE / WebSocket 接口、`POST /api/act` 动作与参数详解、数据结构、错误码与常见提示、curl 调用示例、前端封装对照。

## 数据链路

- **推送与拉取**：`GET /api/sse` 只通知「数据变了」，前端去抖后拉 `GET /api/game` 获取完整对局快照（不再使用 AI 专用的 `/api/web/ws`）。
- **动作发送**：高层动作走 `POST /api/act`（网关按 `pending` 自动补 `info.sn`）；兜底走 `POST /api/send` 发送原始协议。
- **身份认证**：`AuthToken` 是账号归属的唯一凭据。HTTP 请求挂在 `X-Auth-Token` 请求头，SSE 挂在 `authToken` 查询参数；可通过 `?authToken=...` 或页面输入框写入 `localStorage`（键 `xingshu.authToken`）。
- **免密链接** 用 `/app/?authtoken=<网页令牌>&xswtoken=<免密令牌>` 或 `/app/play?authtoken=<网页令牌>&xswtoken=<免密令牌>`。生成链接时对两个值分别做 URL 编码。页面会清除链接参数，只把网页令牌交给分流接口。网关验证网页令牌后，使用免密令牌按原有 `{"authToken":"<免密令牌>"}` 格式请求 `/gameTicket`。票据 UID 需与网页身份一致。
- **密码登录** 在页面填写 AuthToken、手机号和密码，已有游戏凭据可按原规则续登。两条路径都请求 `POST /api/login`，不要在密码请求中附加 `xswtoken`。
- **服务发现**：`src/shared/config.ts` 携带 token 向会话服务查询当前账号所在网关地址；可用 `?apiBase=<url>` 或 `VITE_API_BASE` 环境变量强制指定，`?apiBase=same` 表示同源。

## 目录结构

```text
.
├── index.html / play.html        # Vite 多页入口：网关控制台 / 对局棋盘
├── src/
│   ├── gateMain.tsx / playMain.tsx
│   ├── pages/                    # GatePage（开房）与 PlayPage（对局）
│   ├── components/               # 棋盘画布、手牌 Dock、目标选择器、战斗舞台、商店、音频等
│   ├── shared/                   # API 与 SSE 封装、认证、服务发现、棋盘引擎、能力判定与配置 JSON
│   └── styles/                   # 主题与各面板样式
├── public/                       # 静态资源：art/（棋盘、立绘、战斗、商店、状态图标、Spine 动效等）、audio/、boards/、brand/、catalog/、licenses/、platform-tiles/
├── xingshu/                      # 协议与图鉴数据：game-catalog.json、hero_catalog.json、monster-catalog.json、ability_conditions.json、proto-schema.json、c2s/s2c 命令表、map-graphs/
├── console/                      # 星枢协议版控制台（网关/登录 + 对局同页），详见 console/README.txt
├── docs/                         # 文档：API.md（接口文档）、USAGE.md（详细使用文档）
├── app/                          # 构建产物输出目录（不入库）
├── package.json / vite.config.ts / tsconfig.json
```

## 本地开发

环境要求：Node.js 20+、npm。

```bash
npm ci
npm run dev
```

开发服务器默认监听 `http://localhost:5173`。页面默认直连由服务发现返回的公网网关；`vite.config.ts` 中把 `/api`、`/xingshu` 代理到 `https://astral.muqingxi.com:33221`，仅作为兜底（支持 WebSocket）。

## 构建与部署

```bash
# 构建给 Java 网关（XingShu-WebServe）托管：base=/app/，产物输出到 app/
npm run build

# 构建到站点根目录静态托管（EdgeOne 等）：base=/，产物输出到 app/
npm run build:root

# 本地预览构建产物
npm run preview
```

- `npm run build` 会先执行 `tsc --noEmit` 类型检查，再 `vite build` 输出到 `app/`。
- 两种产物的区别仅在 `base`：`/app/` 部署时对局页地址为 `/app/play`；站点根目录部署时，页面跳转使用真实的 `play.html`。
- `app/` 已被 `.gitignore` 忽略，构建产物不入库；在 Java 网关仓库中，本仓库即位于 `XingShu-WebServe/src/main/resources/static/`。

## console/ 协议版控制台

`console/` 是脱离游戏客户端、由 Python 网关完成账号授权、裸 TCP 连接与 protobuf 收发的「协议版」控制台，把「网关 / 登录」与「对局」合成一个页面：

- `console/index.html`：单文件快照版（子页面内嵌，便于分发）
- `console/live/`：拆分版入口，子页面位于 `console/live/pages/gate_ui.html`、`play_ui.html`，修改后刷新即可生效

`console/live/pages/` 下的页面为唯一真源，单文件快照由 `XingShu-Dev/tools/build_console_snapshot.py` 生成。页面使用方式与常见问题详见 [`console/README.txt`](console/README.txt)。

## 版权与致谢

- 本项目是 AstralParty-XingShu（星枢）的网页端组成部分，代码遵循主仓库的《AstralParty-XingShu 许可与合理使用条款》：源码公开、限个人非商用，衍生分支须署名并保持同条款开源。
- `public/art`、`public/audio` 等目录中的游戏美术、文本与音画资产源自《吉星派对》（Astral Party），版权归原权利人所有，不随本项目代码许可证重新授权；相关资源说明见 `public/licenses/`。

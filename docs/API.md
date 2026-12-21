# 星枢工坊 · 网页版 接口文档

本文档描述 **星枢工坊 · 网页版（XingShu-Web）** 前端所对接的全部网关接口：HTTP、SSE 与 WebSocket 的路径、鉴权、参数与返回结构。

- 前端实现：`src/shared/api.ts`（请求与 SSE 封装）、`src/shared/config.ts`（服务发现）、`src/shared/auth.ts`（AuthToken 存取）
- 服务端实现：主仓库 `XingShu-WebServe`（Spring Boot，`com.example.xingshuwebserve.web` 等包）
- 「网关」在本文中均指 `XingShu-WebServe`；接口行为以它为准。
- 快速上手与页面操作见 [USAGE.md](USAGE.md)，项目简介见 [README.md](../README.md)。

## 目录

1. 基础约定（服务发现 / 路径形态 / 鉴权 / 错误格式 / CORS / 页面分发）
2. 接口总览
3. 会话与登录
4. 对局数据与实时推送
5. 静态目录
6. 高层动作 `POST /api/act`
7. 原始协议 `POST /api/send`
8. AI 与网页 WebSocket
9. 诊断接口
10. 数据结构
11. 错误与常见提示
12. 调用示例
13. 前端封装对照

---

## 1. 基础约定

### 1.1 Base URL 与服务发现

前端不写死后端地址，按以下顺序确定 API Base（`src/shared/config.ts`）：

1. URL 查询参数 `?apiBase=<url>`；`?apiBase=same` 表示同源（`window.location.origin`）
2. 构建时环境变量 `VITE_API_BASE`
3. 携带 AuthToken 向会话服务查询：

```http
GET https://muqingxi.com:2345/proxy/xingshuSession
x-auth-token: <AuthToken>
```

响应 JSON 为 `{ "url": "https://..." }`（仅接受 http/https，同一 token 结果在页面生命周期内缓存）。

4. 没有 token 时兜底 `https://astral.muqingxi.com:33221`
5. `?apiBase=` 会在网关页与对局页互相跳转时自动携带（`src/shared/links.ts`）

### 1.2 路径双形态

除会话管理 `/api/sessions` 外，游戏与目录接口都同时注册了两种路径：

| 形态 | 路径 | 说明 |
| --- | --- | --- |
| 单账号 | `/api/<endpoint>` | 作用于当前 AuthToken 归属的账号 |
| 多账号 | `/api/s/{key}/<endpoint>` | 指定会话；`{key}` 通常是手机号，免密上线且 token 无账号归属时可能是 `uid<uid>` |

- `{key}` 必须与 AuthToken 归属一致，否则返回 `403`（`AuthToken 归属 X，与路径账号 Y 不一致`）。
- 前端封装：`sessionPrefix(key)` 为空串时用 `/api`，否则用 `/api/s/<key>`。
- 下文未特别说明的端点均写作 `/api/<endpoint>`，多账号路径替换前缀即可。

### 1.3 鉴权

服务端 `AuthInterceptor` 对 `/api/**` **全量拦截，没有白名单**（登录接口也要带 token），仅放行 CORS 预检和 `OPTIONS`。

token 提取顺序（先到先得）：

1. 请求头 `X-Auth-Token`（推荐）
2. 请求头 `Authorization: Bearer <token>`
3. query / form 参数 `authToken`（或 `auth_token`）
4. query 参数 `token`

浏览器限制与对应做法：

- **SSE**（`EventSource`）不能设头：用 query `authToken`
- **WebSocket** 不能设头：用 query `authToken`，或连接后首包发送 `{"authToken":"<token>"}`

前端约定：

- AuthToken 存在 `localStorage` 的 `xingshu.authToken`
- `?authToken=...` 只在页面打开时采纳一次，写入 localStorage 后立刻从地址栏摘除
- 切换 token 会清掉路由缓存并重新加载页面

> token 只由自建 Auth 服务器签发。`/api/login` 不是「凭密码换 token」，而是把游戏凭据（手机号/密码）绑到已校验的 token 上；成功后回包会带上 `authToken`（通常就是原 token）与 `authTokenHeader: "X-Auth-Token"`。

鉴权失败响应（401/403 也返回 JSON，便于前端解析 `error`）：

```json
{ "ok": false, "code": 401, "error": "消息", "message": "消息" }
```

### 1.4 响应与错误格式

| 场景 | HTTP 状态 | 响应体 |
| --- | --- | --- |
| 成功 | `200` | JSON，通常含 `"ok": true` |
| `/api/act`、`/api/send` 业务失败 | `400` | `{ "ok": false, "error": "原因" }` |
| 登录 / 重连 / 删会话业务失败 | `409` 或 `404` | `{ "ok": false, "error": "..." }` |
| 参数缺失（如手机号为空） | `400` | `{ "ok": false, "error": "手机号不能为空" }` |
| 鉴权失败 / 越权 | `401` / `403` | `{ "ok": false, "code": ..., "error": ..., "message": ... }` |

前端 `reqJson` 对非 JSON 回包兜底为 `{ ok: false, error: <文本或 HTTP 状态码> }`。

### 1.5 CORS（`WebConfig`）

- `allowedOrigins: *`
- 允许方法：`GET`、`POST`、`DELETE`、`OPTIONS`
- 允许请求头：`Content-Type`、`X-Auth-Token`、`Authorization`
- 暴露响应头：`X-Auth-Token`
- 预检缓存：3600 秒

### 1.6 页面分发（`PageController`）

网关同时托管前端页面（React 构建产物 `classpath:/static/app/`）：

| 路径 | 内容 |
| --- | --- |
| `/`、`/index.html`、`/gate`、`/gate.html`、`/app`、`/app/`、`/app/index.html` | 网关开房控制台（`app/index.html`） |
| `/play`、`/play.html`、`/app/play`、`/app/play.html` | 实时对局棋盘（`app/play.html`） |
| `/console` | 协议版控制台单文件快照 |
| `/console-live` → 302 → `/console-live/` | 协议版控制台拆分版（`static/console/live/`） |
| `/favicon.ico` | `204` 空响应 |

若前端尚未构建，页面入口返回 `500` 并附构建提示文本。

---

## 2. 接口总览

| 方法 | 路径 | 说明 | 前端封装 |
| --- | --- | --- | --- |
| GET | `/api/sessions` | 会话列表 | `api.getSessions()` |
| POST | `/api/sessions` | 新建账号会话（密码登录） | `api.createSession()` |
| GET | `/api/sessions/{key}` | 单个会话状态 | — |
| DELETE | `/api/sessions/{key}` | 删除会话并清内存凭据 | `api.deleteSession()` |
| POST | `/api/login` | 手机号+密码登录并绑定 token | `api.login()` |
| POST | `/api/login/auth` | 免密全渠道一键上线 | `api.loginAuth()` |
| POST | `/api/logout` | 退出登录 | `api.logout()` |
| POST | `/api/reconnect` | 重连游戏服务器 | `api.reconnect()` |
| GET | `/api/state` | 连接状态与会话状态 | `api.getState()` |
| GET | `/api/game` | 完整对局快照 | `api.getGame()` |
| GET | `/api/map` | 地图快照（地与邻接表） | — |
| GET | `/api/events?since=` | 连接级事件 | — |
| GET | `/api/frames?since=&data=` | 收发帧 | — |
| GET | `/api/rooms?mode=` | 大厅房间列表 | `api.getRooms()` |
| GET | `/api/sse` | SSE 推送（v1/v2） | `useGameLive()` |
| GET | `/api/room-options` | 模式 / 地图目录 | `api.getRoomOptions()` |
| GET | `/api/heroes` | 英雄与技能表 | `api.getHeroes()` |
| GET | `/api/cards` | 卡牌名表 | `api.getCards()` |
| GET | `/api/chips` | 筹码 / 遗物 / 天赋表 + 模式表 | `api.getChips()` |
| GET | `/api/monsters` | 怪物表 | — |
| GET | `/api/abilities` | 卡牌 / 技能释放条件 | `api.getAbilities()` |
| GET | `/api/protocol` | C2S/S2C 协议目录 | — |
| GET | `/api/room-states` | 房间状态数字 → 文案 | — |
| POST | `/api/act` | 高层动作（自动补 `info.sn`） | `api.act()` |
| POST | `/api/send` | 发原始协议（`values` 自带 `info.sn`） | `api.sendRaw()` |
| GET | `/api/ai/help` | AI 指令说明 | `api.aiHelp()` |
| GET | `/api/ai/view?format=ai\|web` | 当前可操作视图 | — |
| POST | `/api/ai/cmd` | 执行一条最短指令 | `api.aiCmd()` |
| WS | `/api/ai/ws?key=` | AI 长连接（`xingshu-ai/2`） | AI 调试页 |
| WS | `/api/web/ws?key=` | 网页版长连接（`xingshu-web/1`） | — |
| GET | `/api/illegal?limit=` | 最近非法操作记录 | `api.getIllegal()` |
| GET | `/api/illegal.zip` | 非法操作记录打包下载 | — |

---

## 3. 会话与登录

### 3.1 `GET /api/sessions`

列出当前进程内的账号会话与内存中可恢复的凭据。带 AuthToken 时只返回该 token 归属的那一份（手机号属于账号隐私）。

**响应**

```json
{
  "ok": true,
  "count": 1,
  "sessions": [
    {
      "key": "13800000000",
      "phone": "13800000000",
      "nick": "玩家昵称",
      "phase": "IDLE",
      "connected": true,
      "accountId": 12345,
      "sessionId": 67890,
      "pingMs": 42,
      "roomId": 0,
      "roomState": 0,
      "myPlayerId": 0,
      "hasAccessToken": true,
      "hasPassword": true
    }
  ],
  "saved": [],
  "note": "每个会话是一条独立连接；凭据只驻留内存、不落盘；key 就是手机号，用 /api/s/{key}/* 操作指定账号"
}
```

说明：`saved` 是内存里有凭据但当前进程还没建会话对象的账号。每个会话各自一条游戏连接，互不挤占。

### 3.2 `POST /api/sessions`

新建（或复用）账号会话并登录。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `phone` | string | 是 | 手机号；为空返回 `400 手机号不能为空` |
| `password` | string | 首次必填 | 首次登录（无内存凭据）不填密码返回 `400 首次登录需要密码` |
| `deviceId` | string | 否 | 设备标识 |
| `device` | object | 否 | 设备对象，优先级高于 `deviceId` 与 token 下发设备 |
| `key` | string | 否 | 会话 key，默认取手机号 |

**响应**：登录成功 `200`，否则 `409`。成功且绑定 token 归属时附 `sessionBound: true`。

### 3.3 `GET /api/sessions/{key}`

返回单会话 `status()`。`key` 非 token 归属 → `403`；不存在 → `404 没有这个会话`。

### 3.4 `DELETE /api/sessions/{key}`

停止该会话（断开游戏连接）并清除内存凭据。`key` 非自己 → `403`。

### 3.5 `POST /api/login`

手机号 + 密码登录，并把游戏凭据绑定到当前 AuthToken。

**请求体**：与 `POST /api/sessions` 相同（`phone`、`password?`、`deviceId?`、`device?`、`key?`）。

**处理流程**

1. 先向 Auth 服务器校验当前 AuthToken → UID，失败直接 `401`
2. 无密码且无内存凭据 → `400 首次登录需要密码`
3. 登录游戏成功 → 回发 `authToken`（复用原 token）、`authTokenHeader: "X-Auth-Token"`、`sessionBound`

**响应**（`200` 成功 / `409` 失败）：`{ ok, key, authToken, authTokenHeader, sessionBound, ... }`。

### 3.6 `POST /api/login/auth`

免密全渠道一键上线：用当前 AuthToken 向星枢 Auth 换取多渠道游戏票据（`sid + appId + device`），不需要手机号和密码。

**请求体**：无（可带 `{ "key": "..." }` 指定会话）。

**响应**（`200` 成功 / `409` 失败）：

```json
{
  "ok": true,
  "key": "uid12345",
  "uid": 12345,
  "nick": "昵称",
  "platform": "STEAM_CN",
  "appId": 1001,
  "sessionBound": true,
  "authTokenHeader": "X-Auth-Token"
}
```

`key` 的推导：token 归属已知时用归属 key，否则用 `uid<uid>`。

### 3.7 `POST /api/logout` / `POST /api/reconnect`

- `logout`：退出当前账号会话（`200` 成功 / `409` 失败）。前端成功后清除路由缓存。
- `reconnect`：让会话重新连接游戏服务器（`200` 成功 / `409` 失败）。

### 3.8 `GET /api/state`

返回连接与会话状态（`status()` + 当前 token 的 Auth 信息）。

**响应字段**

| 字段 | 说明 |
| --- | --- |
| `key` | 会话 key |
| `phase` | 连接阶段文案（如 `IDLE` / `CONNECTING` / `CONNECTED` 等） |
| `connected` | 是否已连上游戏服务器 |
| `nick`、`accountId` | 游戏账号信息 |
| `platform`、`appId`、`authMode` | 授权来源信息 |
| `deviceId`、`device` | 设备信息 |
| `hasExternalTicket` | 是否可用 Auth 票据免密 |
| `uptimeSec` | 已连接时长（秒） |
| `lastSeq` | 最近连接事件序号 |
| `changeSeq` | 对局变更序号（SSE 快照去重依据） |
| `myPlayerId`、`roomId`、`roomState` | 当前玩家 / 房间 / 房间状态数字 |
| `watchCode` | 观战码（开局后才有） |
| `canExternalLogin` | 当前 token 是否支持一键上线 |
| `authUid`、`authNick`、`authPlatform` | 当前 AuthToken 的账号信息 |

房间状态数字：`0` 无、`1` 等待、`10` 选英雄、`15` 选皮肤、`20` 准备（加载）、`25` 游戏中、`30` 结束。

---

## 4. 对局数据与实时推送

### 4.1 `GET /api/game`

返回完整对局快照 `GameViewResponse`，是前端渲染棋盘的唯一数据源。

```json
{
  "ok": true,
  "connected": true,
  "phase": "CONNECTED",
  "nick": "玩家",
  "accountId": 12345,
  "sessionKey": "13800000000",
  "changeSeq": 321,
  "roomStateText": "游戏中",
  "game": { }
}
```

网关在基础快照上补充：

- 每个玩家补 `isSelf`（`id == myPlayerId`）
- 每条 pending 补 `isMine`（`playerId == myPlayerId`，或剧情协议 `NotifyStoryC2S` 且 `playerId == 0` 且该 `sn` 未使用过）

`game` 字段见 [10.2 GameSnapshot](#102-gamesnapshot)。

### 4.2 `GET /api/map`

简化的地图快照，只取地图相关字段。

```json
{
  "ok": true,
  "roomId": 123456,
  "mapId": 82017,
  "mapName": "森秋幻境",
  "mapKey": "Map_024",
  "mapMatch": 0.92,
  "nodeCount": 56,
  "lands": [],
  "graph": { "0": [1, 37] },
  "nodes": { "0": { "x": 0, "z": 0, "type": 1, "spawn": 1 } },
  "builtBuildings": { "槽位guid": { "nodeId": 12, "buildId": 1001, "playerId": 3 } }
}
```

### 4.3 `GET /api/events?since=0`

连接级事件（登录、连接、重连、日志等）：`{ "events": [...], "lastSeq": 123 }`。`since` 传上次的 `lastSeq` 做增量。

### 4.4 `GET /api/frames?since=0&data=0`

收发帧日志：`{ "frames": [...], "out": [...], "lastSeq": 456 }`。`data=1` 时 `frames[].data` 携带解码后的 payload。

### 4.5 `GET /api/rooms?mode=4`

查询大厅房间列表。`mode` 为模式 id；`all` 或 `*` 查询全部模式；非法值按 `4` 处理。

```json
{
  "ok": true,
  "count": 2,
  "rooms": [
    {
      "roomId": 123456,
      "mode": 4,
      "modeName": "合作挑战",
      "mapId": 82017,
      "mapName": "森秋幻境",
      "roomServerId": 3,
      "masterId": 1001,
      "playerCount": 1,
      "isPwd": false,
      "difficulty": 0,
      "upgradePlan": 5
    }
  ],
  "note": "roomServerId 是房间所在服务器，JoinRoomC2S 必须带上"
}
```

> 进房（`action: "joinRoom"`）时若不带 `roomServerId`，网关会优先复用本接口留下的房间线索，否则再 `SearchRoomC2S` / 全模式查房兜底。**建议列表项直接带 `roomServerId` 调用。**

### 4.6 `GET /api/sse`（多账号 `/api/s/{key}/sse`）

参数：

| 参数 | 说明 |
| --- | --- |
| `authToken`（query） | 必填，SSE 无法设请求头 |
| `snapshot` | `1` 使用 **v2**（推完整快照）；省略或 `0` 为 **v1**（只推变更通知） |

响应头：`X-Accel-Buffering: no`、`Cache-Control: no-store, no-transform`（避免 Nginx 缓冲）。

#### v2（`snapshot=1`，前端使用）

| 事件名 | data | 时机 |
| --- | --- | --- |
| `hello` | `{"t":"hello","proto":"xingshu-sse/2","session":"<key>","presence":{...}}` | 建连立即发送 |
| `snapshot` | 完整 `GameViewResponse`（`JSON.parse(ev.data)`） | 首帧、重连、状态变化（120ms 去抖按 `changeSeq` 去重） |
| `ping` | `{"t":"ping","ts":1700000000000}` | 每 20 秒 |

前端收到 `snapshot` 后直接渲染，无需再拉 `/api/game`。

#### v1（兼容旧网页）

| 事件名 | data | 时机 |
| --- | --- | --- |
| `hello` | `{"t":"hello","proto":"xingshu-sse/1","session":"<key>","presence":{...}}` | 建连立即发送 |
| `changed` | `{"t":"changed","seq":12,"changeSeq":34,"phase":"CONNECTED","roomId":123456,"roomState":25}` | 状态变化（300ms 去抖，指纹 `changeSeq\|phase\|roomId\|roomState` 相同不重推） |
| `ping` | `{"t":"ping","ts":...}` | 每 20 秒 |

前端收到 `changed` 后去抖拉一次 `GET /api/game`。

#### 观察者与保活

SSE、AI WS、网页 WS 共用同一份「观察者在场表」：

- 任一观察者在线 → 保持与游戏服务器的连接
- 最后一个观察者离开 → 立即断开游戏连接（不退房、不退出对局）
- 观察者重新接入 → 按内存凭据自动恢复连接（被挤下线 `10020` 后不自动恢复）
- 全部观察者断开 **60 秒**后，服务器会主动退房

#### 前端断线兜底（`useGameLive`）

- `EventSource` 自动重连；watchdog 每 500ms 检查：
  - `connecting` 3 秒无信号 / 已连接 30 秒无信号 → 标记离线、主动重建
  - 离线期间低频 `GET /api/game` 兜底（≥2.5 秒一次）
- 无 token 时不建连，直接给出提示「未绑定 AuthToken：点右上角「登录」填写」

---

## 5. 静态目录

以下接口均为只读目录（仍需有效 AuthToken，但不要求绑定会话账号）：

| 接口 | 响应要点 |
| --- | --- |
| `GET /api/room-options` | `{ ok, modes: RoomModeSpec[], maps: RoomMapSpec[], defaultMap: Record<modeId,mapId> }` |
| `GET /api/heroes` | `{ ok, count, heroes: HeroCatalogEntry[], names: Record<id,name>, skillTable: Record<skillId,{name,cooldown,heroId}> }` |
| `GET /api/cards` | `{ ok, count, cards: Record<cardId,{name,cost,cardType,target,description,...}> }` |
| `GET /api/chips` | `{ ok, count, chips: Record<chipId,{name,qualityName,desc,...}>, modes: [...] }` |
| `GET /api/monsters` | `{ ok, count, monsters: [...] }` |
| `GET /api/abilities` | `{ ok, version, generatedAt, cards: Record<id,AbilityCondition>, skills: Record<id,AbilityCondition> }` |
| `GET /api/protocol` | C2S 命令号与 S2C 名称目录（`commands.catalog()`） |
| `GET /api/room-states` | `{ ok, states: { "0": "无", "1": "等待", "10": "选英雄", "15": "选皮肤", "20": "准备", "25": "游戏中", "30": "结束" } }` |

### 5.1 模式与地图（`room-options`）

当前网关内置模式表（`RoomCatalog.MODES`）：

| id | 名称 | kind | seasonal | hasDifficulty | hasUpgrade | defaultUpgrade | labels |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4 | 合作挑战 | pve | 否 | 是 | 否 | 4 | 无标签 / 完成任务 / 快速通关 / 新手局 / 高端局 |
| 1 | 标准模式 | pvp | 否 | 否 | 是 | 1 | 无标签 / 新手局 / 高端局 |
| 3 | 激战模式 | pvp | 是 | 否 | 是 | 1 | 无标签 / 新手局 / 高端局 |
| 7 | 礼物大作战 | pvp | 是 | 否 | 否 | 1 | 无标签 / 新手局 / 高端局 |
| 11 | 幸运星争夺战 | pvp | 是 | 否 | 是 | 6 | 无标签 / 新手局 / 高端局 |
| 12 | 畸变组件 | pve | 是 | 是 | 否 | 4 | 无标签 / 完成任务 / 快速通关 / 新手局 / 高端局 |

地图表（`RoomCatalog.MAPS`，格式 `id 名称 (mode, hasStory)`）：

- 模式 4：`82017 森秋幻境`、`82016 异变图书馆`、`82015 园林中庭(story)`、`82014 幽魂暗巷`、`82013 龙宫游乐园(story)`、`82012 魔法学院`、`82010 水乡古镇`、`82008 御魂庆典`、`82007 星趴·梦想号`
- 模式 1 / 3：`81003 游乐园`、`81005 樱花小镇`、`81004 十字路口站`、`81006 魅影都市`、`81011 丛林冒险`
- 模式 7：`82009 礼物广场`；模式 11：`81007 梦想号-上层甲板`；模式 12：`83001 海选赛运动场`、`83002 淘汰赛运动场`、`83003 决赛大赛场`

默认地图（`defaultMap`）：`1→81003，3→81003，4→82017，7→82009，11→81007，12→83002`。

> 实测（服务端）：模式 4 目前只有 `82017 森秋幻境` 能建房，其余会回 `11016 RoomMapNotExist`。

### 5.2 英雄（`heroes`）

`HeroCatalogEntry` 关键字段：

| 字段 | 说明 |
| --- | --- |
| `id`、`name` | 英雄 id / 名称 |
| `skills` | PVP 技能列表 `[{id,name,cooldown}]` |
| `pveSkills` | PVE 技能列表 |
| `pvePotentialSkills` | 潜能突破后的技能列表 |
| `activeSkillId`、`pveActiveSkillId`、`pvePotentialActiveSkillId` | 各模式主动技能 id |
| `pvePotentialId` | 潜能 id |

PVP / PVE / 潜能是三套技能 id（例如南希露 120：PVP `12001`、PVE `12002`、潜能 `12003`）；`/api/act` 的 `useEffectCard` 在放技能时会自动按房间模式与潜能校正 `skillId`。

### 5.3 卡牌与筹码

- `/api/cards`：`cards` 为 `cardId → { name, cost, cardType, target, description, params }`，手牌 / 商店 / 选卡协议里只有数字 id，名称靠它映射。
- `/api/chips`：`chips` 是筹码 / 遗物 / 天赋表（`name`、`qualityName`、`desc`），`modes` 是模式表（含手牌上限）。

### 5.4 释放条件（`/api/abilities`）

`cards` / `skills` 的值为 `AbilityCondition`：

| 字段 | 说明 |
| --- | --- |
| `id`、`kind`、`name`、`desc` | `kind`: `card` \| `skill` |
| `use` | `normal` 普通主动 / `battle` 战斗窗口 / `counter` 反制 / `auto` 自动 / `unusable` 不能用 / `passive` 被动 / `special` |
| `range` | 距离上限（BFS 步数），`null` 不限 |
| `units` | 单位目标限制 `{min,max,relation?,requiresBuff?}`；`relation`: `self`\|`ally`\|`player`\|`hostile`\|`monster`\|`any` |
| `nodes` | 地块目标限制 `{min,max,land?: 'any'\|'buildable'}` |
| `presence` | 存在性前提 `{range, relation, min?}` |
| `aoe` | 范围效果 `{range, relation}` |
| `extra` | `dice` \| `direction` \| `choice` \| `cardSelect` |
| `directionBreakBacktrack` | 方向类卡（20011 方向抉择、20026 定向加速）可选来路 |
| `cardSelect` | 选牌数量 `{min,max}` |
| `pve` | `normal` 正常 / `ignore` PVP 专用、PVE 忽略 / `unsupported` PVE 不支持 |
| `heroId`、`heroName`、`cooldown` | 技能专用 |

---

## 6. 高层动作 `POST /api/act`

前端只写「我要做什么」，由网关决定协议名、字段与 `info.sn`。

### 6.1 通用规则

**请求体**：`{ "action": "<动作名>", ...参数 }`

**响应**

- 成功：`200`，`{ "ok": true, "sent": { "type": "ThrowDiceC2S", "cmd": 1001, "bytes": 12, "sn": 34, "values": { ... } } }`
  - `sent` 是网关发包结果（`type` 协议名、`cmd` 命令号、`bytes` 字节数），多数动作附加 `sn`（实际使用的序号）与 `values`（实际发出的字段）
  - 房间 / 英雄类动作附加 `heroName`、`modeName`、`mapName`、`roomKey` 等可读信息
- 失败：`400`，`{ "ok": false, "error": "原因" }`，并写入非法操作记录（`/api/illegal`）

**sn 规则**

1. 参数 `sn` 显式给定则用之；否则由网关 `autoSn(proto)` 按服务端下发的 pending 自动取
2. 参数 `expectedSn` 可选：与当前 `autoSn` 不一致时直接报错（移动窗口 / 剧情已变化），用于防止照着旧界面操作
3. 同一个 `(协议, sn)` 只能发一次；重发会报「已经发过了」（服务端会回 `11022`），等服务端推新 pending 再发
4. 找不到待处理的该协议 → 报错「现在没有待处理的 X（看 /api/game 的 pending）」；唯一例外是 `useEffectCard` 的纯跳过（`cardId=0` 且无技能参数）是幂等的，窗口已结束时返回 `{ "ignored": true, "reason": "..." }`（位于 `sent` 中）

**掷骰类前置闸门**（`throwDice` / `battleDice` / `gambleDice` / `bombDice` / `rollGold`）：若当前有其它待处理协议，直接拒绝并提示怎么处理：

| 待处理协议 | 提示内容 |
| --- | --- |
| `UseEffectCardC2S` | `{"action":"useEffectCard","cardId":0}` 跳过 |
| `MoveC2S` | 掷骰已结算：`{"action":"move","direction":<nodeId>}` |
| `ChoiceDirectionC2S` | 现在要选方向：`{"action":"choiceDirection","direction":<nodeId>}` |

**未知动作 / 兜底**：`action` 名首字母大写 + `C2S`（若未以 `C2S` 结尾）如果恰好在协议表里（如 `buyRelic` / `BuyRelicC2S`），直接按该协议名发送，只带 `info.sn`。否则返回可用动作清单。

**`info.useTime`**：所有带 `info` 的动作可选带 `useTime`（透传，默认 0）。

### 6.2 房间与准备流程动作

| action | 协议 | 参数 | 说明 |
| --- | --- | --- | --- |
| `createRoom` | `CreateRoomC2S` | `mode`、`mapId`、`name`、`password` / `pwd`、`upgradePlan`、`timePlan`、`speedType`、`difficulty`、`roomLabel`、`skipStory` | 见下 |
| `joinRoom` | `JoinRoomC2S` | `roomId`（必填）、`password` / `pwd`、`slot`、`roomServerId` | 房间列表项请原样带上 `roomServerId` |
| `ready` | `RoomReadyC2S` | `isReady`（默认 `true`） | 准备 / 取消准备 |
| `start` | `StartGameC2S` | `isAddBot`（默认 `true`） | 房主开局 |
| `exitRoom` | `ExitRoomC2S` | `exitType`（数值） | 前端传 `3` |
| `applyChangeSlot` | `ApplyChangeSlotC2S` | `targetId`、`isCancel`（默认 `false`） | 申请换位 |
| `opsChangeSlot` | `OpsChangeSlotC2S` | `applyId`、`isAgree`（默认 `true`） | 处理换位申请 |
| `praisePlayer` | `PraisePlayerC2S` | `playerIds` 或 `playerId`（数组） | 赛后点赞，必填 |
| `syncRoom` | `SyncRoomC2S` | `roomId`（默认当前房间） | 强制以服务端房间快照为准 |
| `identify` | 无（本地） | `playerId` | 手动指定自己的玩家 id，不发协议 |
| `affirmHero` | `AffirmHeroC2S` | `auto`（默认 `true`）、`defaultHeroInfos?`、`campaignHeroInfoMap?` | 确认英雄；`auto:true` 为随机，`false` 为确认当前选择 |
| `chooseHero` | `ChoiceHeroC2S2` | `heroId`（必填 > 0）、`hasHero?`、`useAdorn?`、`pveLevel?`、`skinPendant?`、`pveTalentId?` | 选英雄（立即生效）；潜能已突破时自动补 `pveTalentId` |
| `choiceHero` | `AffirmHeroC2S` | `heroId`（必填 > 0）、`roomKey?`、`pveLevel?`、`pveTalentId?`、`useAdorn?` | 以 `defaultHeroInfos` 形式确认具体英雄（`roomKey` 默认自己 `slot`） |
| `chooseSkin` | `ChooseSkinC2S` | `heroId?`（默认自己英雄）、`useAdorn`、`affirmed`（默认 `true`）、`skinPendant` | 确认皮肤 |
| `loadProgress` | `RefreshRoomStateC2S` | `progress`（0..100，默认 `100`） | 上报加载进度，收齐后进入 `state=25` |

**`createRoom` 参数细节**

| 参数 | 默认 | 约束 |
| --- | --- | --- |
| `mode` | `1` | 必须是模式表里的 id，否则报错并列出可用模式 |
| `mapId` | 该模式默认地图 / 首图 | 必须属于该模式，否则报错并列出可选地图 |
| `name` | `"<模式名> · <地图名>"` | 超过 36 字符截断 |
| `password` / `pwd` | `""` | 超过 12 字符截断；空 = 无密码房 |
| `upgradePlan` | PVE 固定 `5`；PVP 用模式 `defaultUpgrade` | — |
| `timePlan` | `2` | 夹到 `1..3`（1 短 / 2 中 / 3 长） |
| `speedType` | `2` | 夹到 `1..2`（1 普通 / 2 快速） |
| `difficulty` | PVE `0`；PVP `2` | 夹到 `0..3`；**PVE 强制 `0`** |
| `roomLabel` | `0` | 夹到 `0..99` |
| `skipStory` | `false` | 仅当地图 `hasStory=true` 时才发 `true` |

> PVE（合作挑战 / 畸变组件）建房硬约束：`difficulty=0` 且 `upgradePlan=5`，否则服务端回 `10010 ConfigErr`（网关已强制校正）。

**`joinRoom` 行为**

- `password` / `pwd` 超过 12 位截断（与建房一致）
- `roomServerId=0` 时依次尝试：10 分钟内的房间列表线索 → `SearchRoomC2S` → 全模式列表查找
- 密码房未提供密码 → 报错提示需要密码
- 搜不到 → 报错提示房间可能已解散 / 已开局 / 房号错误，建议先查房

### 6.3 通用 SN 动作映射（`SN_ACTIONS`）

| action | 协议 |
| --- | --- |
| `throwDice` | `ThrowDiceC2S` |
| `move` | `MoveC2S` |
| `stopOrContinue` | `StopOrContinueC2S` |
| `triggerEvent` | `TriggerEventC2S` |
| `triggerDestiny` | `TriggerDestinyC2S` |
| `triggerDivination` | `TriggerDivinationC2S` |
| `landChoiceTarget` | `LandChoiceTargetC2S` |
| `pursuit` | `PursuitC2S` |
| `shopBuy` | `ShopBuyC2S` |
| `useEffectCard` | `UseEffectCardC2S` |
| `useQuickCard` | `UseQuickCardC2S` |
| `abandonCard` | `AbandonCardC2S` |
| `bombDice` | `BombThrowDiceC2S` |
| `rollGold` | `RollGoldC2S` |
| `eventDice` | `EventThrowDiceC2S` |
| `moveAgain` | `MoveAgainC2S` |
| `throwDiceResult` | `ThrowDiceResultC2S` |
| `battleDice` | `BattleThrowDiceC2S` |
| `battleCard` | `BattleUseCardC2S` |
| `battleChoice` | `BattleChoiceC2S` |
| `askBattle` | `AskBattleC2S` |
| `gambleDice` | `GambleThrowDicC2S` |
| `startGamble` | `StartGambleC2S` |
| `lottery` | `LotteryChoiceC2S` |
| `selectCard` | `SelectCardC2S` |
| `choiceDirection` | `ChoiceDirectionC2S` |
| `pveShopBuy` | `PVEShopBuyC2S` |
| `pveShopTransfer` | `PVEShopBuyC2S` |
| `pveShopClose` | `PVEShopBuyC2S` |
| `pveChip` | `SelectRelicC2S` |
| `pveChipReroll` | `SelectRelicC2S` |
| `buyRelic` | `BuyRelicC2S` |
| `buyPlant` | `BuyPlantC2S` |
| `vendorBuy` | `VendorBuyCardC2S` |
| `monsterPursuit` | `MonsterPursuitC2S` |
| `pveRoundCard` | `SelectRewardCardC2S` |
| `pveBuildShopCard` | `SelectPlantCardC2S` |
| `pveStory` | `NotifyStoryC2S` |
| `pveTalentUp` | `PveHeroTalentUpC2S` |
| `selectMechanism` | `SelectMechanismC2S` |
| `selectEvent` | `SelectEventC2S` |

另有两个特殊分支（不走 SN 表）：`contendSelect`、`contendConfirm`（见 6.4.8）。

### 6.4 动作参数详解

#### 6.4.1 移动与方向

- `move` → `MoveC2S{info, direction}`
- `choiceDirection` → `ChoiceDirectionC2S{info, direction}`

`direction` 可写 `direction` 或 `nodeId`（显式给定即为准，`0` 是合法出生点，不能当"未给"）。不传时的取值链：

1. 服务端 pending 模板里的 `direction`（仅 `ChoiceDirectionC2S`）
2. 模板里的 `path[0]`（掷骰路径第一格，仅 `ChoiceDirectionC2S`）
3. `me.frontNodeIds ∩ 邻接表`（仅 `MoveC2S`；`ChoiceDirectionC2S` 还会排除来路与自身）
4. 邻接表 − 来路：唯一候选才自动采用

- 多个候选时返回 `-2` 并报错，要求显式传 `direction`
- `MoveC2S` 模板 `forceDir=true`（方向卡）时不排除来路
- 地图缺少某节点的邻接条目时会反查（如 82017 的 0 号出生点）

#### 6.4.2 用牌与技能 `useEffectCard`

`UseEffectCardC2S` 同时承载「打手牌」「放技能」「结束用牌窗口」三种语义。

| 参数 | 说明 |
| --- | --- |
| `cardId` | 卡牌模板 id；`0` = 结束用牌窗口 / 跳过 |
| `skillId` | 技能 id（`useSkill:true` 时生效） |
| `useSkill` | `true` 表示放技能（走 `UseSkill=true + SkillId`） |
| `targetIds` | 单位目标 id 列表 |
| `targetNodeIds` | 地块目标 id 列表 |
| `landBuffUniqueIds` | 地块 buff / 影子 uid 列表（技能 `11102` 需要唯一且仍在场的影子 uid） |
| `targetBuildingGuids` | 建筑槽位 guid 列表（建造牌，如森秋幻境植物牌） |
| `cardUniqueIds` | 打出手牌的 `uniqueId` 列表（`cardId=0` 的用牌窗口里打手牌时用） |
| `useSelectCardIndex` | 选牌序号 |
| `dicePoint`、`devPoint`、`notMove`、`counterPlayer` | 仅在显式传入时透传 |
| `notUseSkill` | 服务端标记「本轮禁放技能」，仅显式传入时透传；客户端跳过请用 `cardId:0` |

行为要点：

- 纯跳过（`cardId=0`、`skillId=0`、`useSkill=false`）且窗口已结束：返回 `{ "ignored": true, "reason": "..." }`
- 放技能时网关自动校正 `skillId`：
  - 传了另一模式的英雄技能 → 换成当前模式的主动技能
  - PVE 且潜能已突破 → 换成潜能主动技能（如璐璐 `11202→11203`）
- `skillId=11102` 必须带唯一且仍在场的 `landBuffUniqueIds`，否则报错「请选择一个仍在场的影子」

#### 6.4.3 战斗

| action | 协议 | 参数 | 说明 |
| --- | --- | --- | --- |
| `askBattle` | `AskBattleC2S` | `isBattle`（默认 `true`） | 应战 / 不战 |
| `battleCard` | `BattleUseCardC2S` | `cardUid`（或 `cardId`）；默认 `0` | 战斗出牌；**`0` = 出牌完毕** |
| `battleDice` | `BattleThrowDiceC2S` | `devPoint?` | 战斗掷骰 |
| `battleChoice` | `BattleChoiceC2S` | `dodge`（默认 `false`） | 闪避（`true`）/ 硬抗（`false`） |

`battleCard` 硬闸：

- `cardUid` 是手牌 `uniqueId`（`p.cards[].uniqueId`），**不是卡牌模板 id**；`0` 表示本场出牌结束
- PVP 一场只收一张：`battle.cardUseState[me]` 已置位时再出非 0 牌直接报错（会被服务端回 `11022`），此时只能发 `cardUid:0`
- PVE 可按剩余点数出多张牌
- `cardUid` 不在当前手牌快照中 → 报错并列出当前手牌 uid

#### 6.4.4 骰子与回合

| action | 协议 | 参数 | 说明 |
| --- | --- | --- | --- |
| `throwDice` | `ThrowDiceC2S` | `devPoint?`、`isMoveNow?`（`true` 才发） | 掷骰 |
| `bombDice` / `rollGold` / `gambleDice` / `moveAgain` | 对应协议 | `devPoint?` | 非 0 才发 |
| `eventDice` | `EventThrowDiceC2S` | `eventId?`、`devPoint?` | 非 0 才发 |
| `throwDiceResult` | `ThrowDiceResultC2S` | `point` | 上报点数 |
| `stopOrContinue` | `StopOrContinueC2S` | `stop`（默认 `false`） | 停下 / 继续前进 |
| `startGamble` | `StartGambleC2S` | `isExec`（默认 `false`）、`guessCode` | 赌博 |
| `lottery` | `LotteryChoiceC2S` | `num`、`vals: number[]` | 抽奖 |
| `triggerDivination` | `TriggerDivinationC2S` | `id`（`0` = 跳过） | 占卜 |
| `triggerEvent` | `TriggerEventC2S` | — | 触发事件 |
| `triggerDestiny` | `TriggerDestinyC2S` | — | 触发命运 |
| `selectCard` | `SelectCardC2S` | `cardIds: number[]`、`idx` 或 `selectIndex`、`targetPlayerId?`、`skillId?` | 选卡；后两项非 0 才发 |
| `useQuickCard` | `UseQuickCardC2S` | `cardId`、`prevPlayerId`、`prevCardId`、`targetId`、`prevTargetId` | 快捷用牌 |
| `abandonCard` | `AbandonCardC2S` | `cardUniqueIds`（或 `cardIds`，元素可为 uid 或 `{uniqueId}`）、`count: "auto" \| n` | 见下 |

`abandonCard`：`cardUniqueIds` 为空且传了 `count` 时，取手牌最后 `n` 张；`count: "auto"` 按手牌上限算（手牌数 − `cardInHandLimit`，上限未知时报错要求先手动弃一次）。

#### 6.4.5 商店 / 筹码 / 遗物 / 建筑

| action | 协议 | 参数 | 说明 |
| --- | --- | --- | --- |
| `shopBuy` | `ShopBuyC2S` | `all?` 或 `idxs` / `idx` / `buyCards`（货架下标）或 `cards` / `cardIds`（卡牌 id → 自动换算下标） | 卡牌商店购买；空列表 = 离开商店 |
| `pveShopBuy` | `PVEShopBuyC2S` | 同上的下标选择、`assistPlayer`、`isClose` | PVE 商店购买；`all:true` 买下全部可买项 |
| `pveShopTransfer` | `PVEShopBuyC2S` | `assistPlayer` 或 `targetId`（>0 必填） | 转账 
| `pveShopClose` | `PVEShopBuyC2S` | — | 发 `{assistPlayer:0, isClose:true}` 关店 |
| `pveChip` | `SelectRelicC2S` | `idx`、`relics?: number[]`、`lv?`、`supLv?` | 选筹码 / 遗物（`isReroll=false`）；`relics:[]` = 不选 |
| `pveChipReroll` | `SelectRelicC2S` | — | 发 `{isReroll:true}` 刷新候选 |
| `buyRelic` | `BuyRelicC2S` | `select`（`2` 买 / `0` 放弃，或 `buy:true/false`）、`exit`（默认 `true`） | 落点买遗物 |
| `buyPlant` | `BuyPlantC2S` | `isBuy` / `buy`（默认 `true`）、`candidateNum?` | 买建筑卡 |
| `vendorBuy` | `VendorBuyCardC2S` | `isBuy` / `buy`（默认 `true`）、`cardId?` | 商贩买卡 |

> 商店「价格 / 折扣 / 是否已买」是服务端下发的模板信息，客户端只回填选择的**下标**。

#### 6.4.6 落点与 PVE 选择

| action | 协议 | 参数 | 说明 |
| --- | --- | --- | --- |
| `landChoiceTarget` | `LandChoiceTargetC2S` | `targetIds: number[]`、`exit?: true` | 落点选目标 |
| `pursuit` | `PursuitC2S` | `selectPlayerId` 或 `targetId` | 追猎 |
| `monsterPursuit` | `MonsterPursuitC2S` | `selectId` 或 `monsterId`（`0` = 不追） | 落点遇怪 |
| `pveRoundCard` | `SelectRewardCardC2S` | `cardIds`（或 `cards`）、`idx` / `selectIndex` | 选奖励卡 |
| `pveBuildShopCard` | `SelectPlantCardC2S` | `cardIds`（或 `cards`）、`idx` / `selectIndex` | 选建筑卡 |
| `pveStory` | `NotifyStoryC2S` | `index`（`0` = 跳过） | 剧情 |
| `pveTalentUp` | `PveHeroTalentUpC2S` | `talentId`（>0 必填）、`roleId?`（默认 `talentUp.roleId` 或自己） | 天赋升级；该协议**没有 `info` 字段** |
| `selectMechanism` | `SelectMechanismC2S` | `select`（默认 `true`） | 机关选择 |
| `selectEvent` | `SelectEventC2S` | `events: number[]`、`idx` | 事件选择 |

#### 6.4.7 带 `expectedSn` 的典型用法

前端在移动 / 剧情等易过时的窗口会带 `expectedSn`：

```json
{ "action": "move", "expectedSn": 34, "direction": 15 }
```

当当前 `autoSn` 与 `expectedSn` 不一致时，网关抛错：移动类为「移动窗口已变化，请按当前箭头重新选择」，剧情类为「剧情已更新，请按当前提示操作」。

#### 6.4.8 遗物 / 筹码竞拍

`action`：`contendSelect`（预选）与 `contendConfirm`（确认）。

| 参数 | 说明 |
| --- | --- |
| `expectedSn` | 当前 `RelicContendC2S` 的 sn |
| `relicId` | 选中的遗物 id（必须在 `relicContend.relicIds` 中） |

- 竞拍状态在 `game.relicContend`：`stage`（1 选择 / 2 比点 / 3 分配）、`sn`、`relicIds`、`choices`（`pid → {id,locked,point}`）、`rolls`、`assign`
- `contendSelect` → `RelicContendSelectC2S{relicId}`；`contendConfirm` → `RelicContendC2S{info:{sn}}`（要求预选 id 与提交一致、未锁定、`stage=1`）
- 比点阶段结束的 `RelicContendPkEndC2S{info:{sn}}` 由网关自动回执，无需手工发送
- 网关会监听 `RelicContendSelectS2C` / `RelicContendS2C` / `RelicContendPkS2C` / `RelicContendResultS2C` 并更新 `relicContend`、回写玩家 `relics`

---

## 7. 原始协议 `POST /api/send`

需要直接发底层协议时使用；**`values` 必须自带 `info.sn`**（不像 `/api/act` 那样自动补）。

**请求体**

```json
{ "type": "ThrowDiceC2S", "values": { "info": { "sn": 34 } } }
```

- `type` 也可写作 `proto`；`values` 也可写作 `payload`（缺 `type` → `400 缺 type（如 ThrowDiceC2S）`）
- `type` 可以省略 `C2S` 后缀（网关自动补）

**响应**：成功 `200` `{ "ok": true, "sent": { "type": "ThrowDiceC2S", "cmd": 1001, "bytes": 12 } }`；失败 `400` `{ "ok": false, "error": "..." }` 并记入非法操作。

协议命令号与名称见 `GET /api/protocol`。

---

## 8. AI 与网页 WebSocket

### 8.1 HTTP 调试口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/ai/help` | `{ ok, proto: "xingshu-ai/2", ws, webWs, authHeader, authHint, help, illegal, illegalZip }` |
| GET | `/api/ai/view?format=ai\|web` | `ai`（默认）：`options + context` 精简视图；`web`：`options + game` 快照 |
| POST | `/api/ai/cmd` | body 为 `{"c":"mv:15"}` / `{"cmd":"..."}`，或直接传 `{"op":"join","roomId":123,"password":"..."}` |

`/api/ai/cmd` 响应：`{ ok, t, cmd, ... }`；`t` 为 `help` / `map` / `rooms` / `ack` / `error` 等。失败时附带当前合法的 `options`，便于调用方换一条重试。

### 8.2 `ws://<host>/api/ai/ws?key=<key>`（`xingshu-ai/2`）

**鉴权**

- query：`?key=<key>&authToken=<token>`，连接即认证
- 或连接后首包发送 `{"authToken":"<token>"}`（也可直接发裸 token）；**10 秒**内未认证会断开
- 未认证时服务端只回 `{"t":"auth-required"}`，不推任何对局数据
- 认证成功回 `{"t":"auth-ok","proto":"xingshu-ai/2",...}`，随后发 `hello` 与首帧 `turn`
- 关闭码：`4001` token 无效、`4003` 账号与 key 不匹配

**帧类型**

| `t` | 说明 |
| --- | --- |
| `auth-required` | 需要首包鉴权 |
| `auth-ok` | 鉴权通过 |
| `auth-failed` | 鉴权失败（随后按 4001/4003 关闭） |
| `hello` | `{ t:"hello", proto:"xingshu-ai/2", help:<指令说明> }` |
| `turn` | 可操作集合变化时推送（200ms 合并，内容指纹相同不推） |
| `ping` | `{ t:"ping", ts, phase }`，每 25 秒，只证明链路活着 |
| `ack` | 指令成功：`{ t:"ack", ok:true, id:<指令>, sent:{type,bytes} }` |
| `error` | 指令失败：`{ t:"error", ok:false, id, error, options }` |
| `help` | 回 `help` 指令：`{ t:"help", proto, help, options }` |
| `map` | 回 `map` 指令：`{ t:"map", map:<mapSnapshot>, options }` |
| `rooms` | 回 `rooms:<mode>`：`{ t:"rooms", mode, roomList, options }` |

**`turn` 结构**

```json
{
  "t": "turn",
  "seq": 12,
  "phase": "CONNECTED",
  "connected": true,
  "waiting": false,
  "options": [{ "id": "dice", "kind": "dice", "meta": {} }],
  "ask": ["ThrowDiceC2S"],
  "errors": [{ "err": 11058, "msg": "当前无法使用这张牌" }],
  "context": {
    "room": {}, "me": {}, "players": [], "monsters": [], "lands": [],
    "turn": {}, "hand": [], "skills": [], "limits": {}, "gameFinish": null
  }
}
```

- `seq` 由 WS 处理器追加，不参与内容去重
- `options[]` 是「现在能做的每一件事」：`id` 为完整指令（原样发回即可）、`kind` 为动作分类、`meta` 为结构化参数
- `context.lands[]` 含 `nodeId / landType / landName / landGroup / isCloudPoint / isRemote`
- `context.monsters[].canCounter=true` 表示被主动攻击时会反击
- 对局结束时 `context.gameFinish = { roomId, winer, finishTime }`，`options` 里有 `exit`

**本地闸门**（不命中不会发往服务器，失败会记入 `/api/illegal`）

- 整条 `id` 必须出现在上一帧 `options` 里
- 多参数指令（`pvBuy:0,2`、`sk:10801@u:20071@n:35`）逐段校验
- 不接受协议名（如 `ThrowDiceC2S`）或自造动作名；`do:<Proto>` 仅在 `options` 里出现对应 `do:` 时可用

### 8.3 AI 指令语法（`xingshu-ai/2`）

```text
建房 / 进房（需调用方自己补参数，密码只能由上层提供）
  mk:<mode>:<mapId>[:<密码>]     或 {"op":"create","mode":4,"mapId":82017,"password":"可选"}
  rooms:<mode>
  join:<roomId>[:<密码>]         或 {"op":"join","roomId":123456,"password":"可选"}
  （密码最长 12 位；不填 = 无密码房；已在房间内需先 exit）

房间 / 准备
  rd / start / exit
  hero:<id>      只选上，不锁定；约 20 秒后网关自动确认
  skin:<n> / load
  sync / map / help

骰子与回合
  dice / bdice / bomb / gold / gamble / evdice / again / pt:<n>
  mv:<nodeId>
  stop / go
  skip

用牌与技能
  uc:<cardId>:<手牌uid>[@u:<单位ID>][@n:<地块ID>][@b:<槽位ID>]
  sk:<skillId>[@u:<unitId>][@n:<nodeId>]
  usecard
  abn:auto | abn:<uid>
  sel:<cardId>

商店与落点
  buy:all | buy:<货架号> | buy:none
  pvBuy:all | pvBuy:<货架号> | pvClose | pvTr:<playerId>
  relic:buy | relic:skip
  plant:buy | plant:skip | vendor:<cardId> | vendor:0
  chip:<idx> | chip:reroll | talent:<id> | round:<cardId> | build:<cardId>
  story:<idx> | mech:y | mech:n | event:<idx>
  pursue:<playerId> | land:<id> | land:exit | mp:<monsterId> | mp:0

战斗
  battle | nobattle | dodge | hit
  bc:<cardUid> | bc:0         （bc:0 = 本场战斗出牌结束）

兜底
  do:<ProtoName>
```

### 8.4 `ws://<host>/api/web/ws?key=<key>`（`xingshu-web/1`）

与 AI WS 共用鉴权、心跳（25 秒）、`turn` 推送与指令闸门，区别是载荷为「网页格式」：包含 `options` 与完整 `game` 快照（`AiView.slimWeb`），供页面直接渲染棋盘。当前 React 前端已改用 SSE v2 + `GET /api/game`，此大连接仍保留可用。

### 8.5 观察者保活

AI WS 与 SSE 共用在场表：任一在线即保持游戏连接；全部断开 60 秒后服务器主动退房；最后一个观察者离开立即断游戏连接但不退房；被挤下线（`10020`）后不自动恢复。

---

## 9. 诊断接口

### 9.1 `GET /api/illegal?limit=20`

返回最近被拦下的非法操作（新的在前），`limit` 夹到 `1..200`。

```json
{
  "ok": true,
  "session": "13800000000",
  "contextSize": 5,
  "items": [
    {
      "t": "2026-12-21 10:00:00",
      "source": "http",
      "cmd": "act:throwDice",
      "error": "现在该处理 UseEffectCardC2S（sn=34），不是 ThrowDiceC2S",
      "before": { "logs": [], "events": [], "frames": [], "out": [], "pending": [] },
      "after": []
    }
  ],
  "zip": "/api/illegal.zip"
}
```

每条记录带「被拦下那一刻」的上下文（前后各 5 条日志 / 事件 / 收发帧 / pending），便于对照 `11022` 这类错误。`source` 可能为 `http`、`ai-http`、`ai-ws` 等。

### 9.2 `GET /api/illegal.zip`

把该会话所有非法操作记录打包为 zip 下载（`Content-Disposition: attachment`）。多账号路径同样可用。

---

## 10. 数据结构

### 10.1 `GameViewResponse`（`/api/game`、SSE `snapshot`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ok` | bool | 恒为 `true` |
| `connected` | bool | 是否已连上游戏服务器 |
| `phase` | string | 连接阶段文案 |
| `nick` | string | 当前账号昵称 |
| `accountId` | number | 游戏账号 id |
| `sessionKey` | string | 会话 key |
| `changeSeq` | number | 变更序号（快照去重、SSE v2 比较用） |
| `roomStateText` | string | 房间状态文案（如「游戏中」） |
| `game` | `GameSnapshot` | 对局快照 |

### 10.2 `GameSnapshot`

| 字段 | 说明 |
| --- | --- |
| `roomId`、`state`、`round` | 房间号、房间状态数字、当前轮数 |
| `myPlayerId`、`curPlayerId` | 我的玩家 id、当前行动者 id |
| `mapId`、`mapDataId`、`mapKey`、`mapName`、`mapType` | 地图信息 |
| `mode`、`modeName` | 模式 id / 名称 |
| `difficulty`、`speedType`、`timePlan`、`upgradePlan`、`roomLabel`、`skipStory` | 房间设置 |
| `mapGraph` | 邻接表 `{ "<nodeId>": [邻居id...] }` |
| `mapNodes` | `{ "<nodeId>": { x, z, type, spawn, name, buildings } }` |
| `players` | `GamePlayerSnapshot[]` |
| `monsters` | `GameMonsterSnapshot[]` |
| `lands` | 地格列表 `[{ nodeId, landType, ownerId, ... }]` |
| `pending` | 待处理协议队列 `PendingAction[]` |
| `shadowTiles` | 影子 / 地块 buff `{ "<nodeId>": [{ uid, index, rounds }] }` |
| `motionEvents` | 移动 / 掷骰演出事件 `[{ seq, dice?, move? }]` |
| `moveRemain` | 剩余移动步数 `{ "<playerId>": n }` |
| `lastDice` | `{ seq, forceDir, isControlMovePoint, playerId, vals, point, movePoint }` |
| `lastMove` | `{ seq, remaining, end, playerId, from, to, nodeIds, path }` |
| `battle` | `GameBattleSnapshot` 或 `null` |
| `logs` | 游戏日志 `[{ seq, t, msg, text, kind }]` |
| `lastError` | 最近一次服务端拒绝 `{ code?, err?, msg?, proto?, t? }` |
| `watchCode` | 观战码 |
| `pveRoles` | 账号养成 `{ "<heroId>": { lv, pveLevel, talents } }` |
| `talentUp` | 天赋升级候选 `{ roleId, talents: [...] }` |
| `gameFinish` | 结算信息 `{ winer, t }` 或 `null` |
| `cardInHandLimit` | 当前模式手牌上限 |
| `relicContend` | 遗物竞拍状态（见 6.4.8） |
| `clueNum`、`clues` | 线索数量与状态 |

### 10.3 `GamePlayerSnapshot`

| 字段 | 说明 |
| --- | --- |
| `id`、`nick`、`slot`、`isBot`、`isSelf` | 身份；`isSelf` 由网关补充 |
| `heroId`、`heroName`、`useAdorn`、`lv`、`pveTalentId` | 英雄与皮肤 / 养成 |
| `cards` | 权威手牌 `[{ cardId, uniqueId, name, cost, battleCost, cardType, description, temp }]` |
| `hand` | 可选旧字段 |
| `relics` | 遗物 / 筹码 id 列表 |
| `skills` | 技能列表 `[{ id, name, cd, cooldown }]` |
| `activeSkillId`、`skillCd`、`skillCds`、`lastSkillId` | 主动技能与冷却 |
| `nodeId`、`backNodeId`、`frontNodeIds` | 所在格、来路、下一岔路候选（须过邻接表校验） |
| `hp`、`maxHp`、`star`、`gold`、`attack`/`atk`、`defense`/`def` | 属性 |
| `ready`、`roomReady` | 准备状态 |
| `useCardNum`、`useCardMaxNum` | 本回合用牌次数 / 上限 |
| `buffs`、`cureNum`、`salaryNum`、`markNum`、`counterNum`、`modifyNum`、`energyNum` | 状态栏计数（`StatusSnapshot`） |
| `battleStats` | 战斗统计 |

### 10.4 `GameMonsterSnapshot`

`id`、`name`、`title`、`heroId`（怪物配置 id）、`heroName`、`nodeId`、`hp`、`maxHp`、`attack`、`defense`、`lv`，以及 `StatusSnapshot` 字段。

### 10.5 `PendingAction`

| 字段 | 说明 |
| --- | --- |
| `id` | C2S 协议号 |
| `name` / `proto` | C2S 协议名（如 `UseEffectCardC2S`） |
| `playerId` | 该待处理项归属的玩家 |
| `sn` | 回显序号；原始协议必须带进 `info.sn` |
| `notBro` | 是否不广播 |
| `isMine` | 网关补充：是否等我处理 |
| `data` | 服务端下发的协议模板（`canUseCardIds`、`relics`、`cards`、`gold`、`direction`、`path` 等） |

### 10.6 `GameBattleSnapshot`

| 字段 | 说明 |
| --- | --- |
| `battleId`、`isEnd`、`isPursuit`、`fightBack` | 战斗标识与标记 |
| `attacker`、`defender` | 战斗方（`GameBattleRole`）：`playerId`、`heroId`、`hp`、`maxHp`、`atk`、`def`、`minAtk`、`maxAtk`、`minDef`、`maxDef`、`dodge`、`cost`（剩余资源点）、`maxCost`、`useCards` |
| `uiRolls` | 掷骰结果 `{ playerId: point }` |
| `uiChoice` | `{ playerId, dodge, val }` |
| `cardUseState` | `{ "<playerId>": true }` 表示本场已出过牌（PVP 一场一张） |

### 10.7 其他

- `SessionSummary`：`key, phone, nick, phase, connected, accountId, sessionId, pingMs, roomId, roomState, myPlayerId, hasAccessToken, hasPassword, error?`
- `LobbyRoomItem`：`roomId, mode, modeName, mapId, mapName, roomServerId, masterId, playerCount, isPwd, difficulty, upgradePlan`
- `RoomModeSpec`：`id, name, kind('pve'|'pvp'), seasonal, hasDifficulty, hasUpgrade, defaultUpgrade, labels[]`
- `RoomMapSpec`：`id, mode, name, hasStory`

---

## 11. 错误与常见提示

### 11.1 `/api/act` 常见报错文案（HTTP 400 `error`）

| 文案片段 | 场景 / 处理 |
| --- | --- |
| `缺 action` | 请求体没有 `action` |
| `未知操作 X（可用：...）` | action 不在表内且不是协议名 |
| `现在没有待处理的 X（看 /api/game 的 pending）` | 当前队列里没这个协议；看 `pending` 或换 `options` |
| `X 的 sn=N 已经发过了` | 同一个 sn 重发（服务端回 `11022`）；等新 pending |
| `移动窗口已变化，请按当前箭头重新选择` | `expectedSn` 过期；重新看 `pending` |
| `剧情已更新，请按当前提示操作` | 剧情窗口 `expectedSn` 过期 |
| `现在该处理 X（sn=N），不是 Y；先 /api/act 处理它` | 掷骰类前置闸门；按提示先处理 pending |
| `move 需要显式 direction：...多个候选` | 未传方向且邻接表有多个候选 |
| `choiceDirection 需要 direction` | 同上 |
| `缺 heroId（可看 /api/heroes）` / `未知英雄 N` | 英雄选择 |
| `不支持的模式 N` / `模式 M（..）没有地图 X` | 建房参数不匹配 |
| `缺 roomId` | 加入房间 |
| `房号 X 是密码房（需要密码）` | 密码房必须提供 `password` |
| `房号 X 在服务端搜不到` | 房间已解散 / 已开局 / 房号错 |
| `本场战斗你已经出过牌` | PVP 只能再发 `battleCard` `cardUid:0` |
| `bc:N 不是当前手牌里的 uid` | 手牌快照旧或 uid 用错；先 `syncRoom` 再试 |
| `缺 talentId（候选看 /api/game 的 talentUp.talents）` | 天赋升级 |
| `pveStory` 相关 | 剧情 |
| `请选择一个仍在场的影子` | 技能 11102 的 `landBuffUniqueIds` 无效 |
| `请等待预选结果` / `已确认筹码` / `筹码选择已变化，请重新选择` | 遗物竞拍 |

### 11.2 服务端错误码（`game.lastError`）

`lastError = { code?, err?, msg?, proto?, t? }`，前端显示为「操作未生效 · <msg 或 错误码 N>」，并在 `err=11058` 时提示「当前无法使用这张牌，请确认距离和目标」。

常见错误码（来自源码注释与实测）：

| 码 | 含义 / 相关 |
| --- | --- |
| `10010` | `ConfigErr`：建房参数非法（PVE 必须是 `difficulty=0`、`upgradePlan=5`） |
| `10013` | 参数非法（如出牌目标字段不对） |
| `11000` | 房间不存在（`JoinRoomC2S` 没带正确的 `roomServerId`） |
| `11016` | `RoomMapNotExist`：该模式没有这张地图 |
| `11022` | 重复 sn / 已在出牌后非法出牌（网关本地也会拦截重复 sn） |
| `11023` | 移动方向非法（如把非相邻的 `frontNodeIds` 当 `direction` 发） |
| `11051` | 目标非法 |
| `11055` / `11056` | 没选地块 / 地块不对 |
| `11058` | 当前无法使用这张牌（距离 / 目标不符） |
| `11065` | `RoomSkillUseNumErr`：技能 id 不属于本模式集合（网关会自动校正） |
| `10020` | 被挤下线（其他客户端登录同一账号）；网关不自动恢复连接 |

### 11.3 前端连接类提示

| 提示 | 原因 |
| --- | --- |
| `未绑定 AuthToken：点右上角「登录」填写` | localStorage 与 URL 都没有 token |
| `拉取对局快照失败：...` | `/api/game` 失败（离线兜底） |
| `上一条动作还在发送中` | 串行闸门，等前一条返回 |
| `动作发送失败：...` | 网络错误或 HTTP 失败 |
| 顶部「网关 SSE 已断开，轮询兜底」 | SSE 连续无信号，watchdog 重建并低频轮询 `/api/game` |

---

## 12. 调用示例

以下用 `BASE` 代表网关地址、`TOKEN` 代表 AuthToken。

### 12.1 免密上线并查看状态

```bash
curl -s -X POST "$BASE/api/login/auth" \
  -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" -d '{}'

curl -s "$BASE/api/state" -H "X-Auth-Token: $TOKEN"
```

### 12.2 建房 → 准备 → 开局

```bash
# 建一个合作挑战（mode=4）森秋幻境（mapId=82017）房间
curl -s -X POST "$BASE/api/act" \
  -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"createRoom","mode":4,"mapId":82017,"difficulty":0,"upgradePlan":5,"timePlan":2,"speedType":2,"skipStory":true}'

# 准备 / 带机器人开局
curl -s -X POST "$BASE/api/act" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"ready","isReady":true}'
curl -s -X POST "$BASE/api/act" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"start","isAddBot":true}'
```

### 12.3 查询大厅并加入房间

```bash
curl -s "$BASE/api/rooms?mode=4" -H "X-Auth-Token: $TOKEN"

curl -s -X POST "$BASE/api/act" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"joinRoom","roomId":123456,"roomServerId":3,"password":""}'
```

### 12.4 对局中的典型操作

```bash
# 看快照与 pending，找自己的待处理项
curl -s "$BASE/api/game" -H "X-Auth-Token: $TOKEN"

# 掷骰（sn 自动补）
curl -s -X POST "$BASE/api/act" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"throwDice"}'

# 跳过用牌窗口
curl -s -X POST "$BASE/api/act" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"useEffectCard","cardId":0}'

# 移动到相邻格 15
curl -s -X POST "$BASE/api/act" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"move","direction":15}'

# 战斗：应战 → 出牌完毕 → 掷骰 → 硬抗
curl -s -X POST "$BASE/api/act" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"askBattle","isBattle":true}'
curl -s -X POST "$BASE/api/act" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"battleCard","cardUid":0}'
curl -s -X POST "$BASE/api/act" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"battleDice"}'
curl -s -X POST "$BASE/api/act" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"battleChoice","dodge":false}'
```

### 12.5 监听 SSE v2

```bash
curl -N "$BASE/api/sse?snapshot=1&authToken=$TOKEN"
```

### 12.6 AI WS 单条指令（HTTP 版）

```bash
curl -s "$BASE/api/ai/help" -H "X-Auth-Token: $TOKEN"

curl -s -X POST "$BASE/api/ai/cmd" -H "X-Auth-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"c":"rooms:4"}'
```

---

## 13. 前端封装对照（`src/shared/api.ts`）

| `api.*` | 请求 | 说明 |
| --- | --- | --- |
| `getSessions()` | `GET /api/sessions` | |
| `createSession({phone,password?,deviceId?,key?})` | `POST /api/sessions` | 登录弹窗备用入口 |
| `deleteSession(key)` | `DELETE /api/sessions/{key}` | 成功后重置路由缓存 |
| `login(key, {phone,password?,deviceId?}, token)` | `POST {prefix}/login` | 指定 token 登录 |
| `loginAuth(key='')` | `POST {prefix}/login/auth` | 一键上线 |
| `getState(key='')` | `GET {prefix}/state` | |
| `logout(key)` | `POST {prefix}/logout` | 成功后重置路由缓存 |
| `reconnect(key)` | `POST {prefix}/reconnect` | |
| `getRoomOptions()` | `GET /api/room-options` | |
| `getCards()` | `GET /api/cards` | |
| `getChips()` | `GET /api/chips` | |
| `getAbilities()` | `GET /api/abilities` | |
| `getHeroes()` | `GET /api/heroes` | |
| `getGame(key, signal?)` | `GET {prefix}/game` | 离线兜底与 v1 用法 |
| `getRooms(key, mode=4)` | `GET {prefix}/rooms?mode=` | |
| `act(key, body)` | `POST {prefix}/act` | `ok:false` 时返回 `error` |
| `sendRaw(key, type, values)` | `POST {prefix}/send` | `values` 需自带 `info.sn` |
| `aiHelp(key)` | `GET {prefix}/ai/help` | |
| `aiCmd(key, c)` | `POST {prefix}/ai/cmd` | |
| `getIllegal(key, limit=20)` | `GET {prefix}/illegal?limit=` | |

后端存在、前端当前未封装的端点：`/api/map`、`/api/events`、`/api/frames`、`/api/monsters`、`/api/protocol`、`/api/room-states`、`/api/ai/view`、`/api/illegal.zip`、`/api/web/ws`。

`useGameLive(sessionKey)` 组合封装：

- 连接 `${base}${prefix}/sse?snapshot=1&authToken=...`
- 维护 `snapshot`（`GameViewResponse | null`）、`game`、`logs`（最多 320 条、按 `seq|t|msg` 去重合并）、`sseState`（`connecting` / `open` / `closed`）、`lastError`、`busy`
- `act(body)` / `sendRaw(proto, values)` 串行发送：返回空串表示成功，否则为错误信息
- `refresh()` 立即拉一次 `/api/game`

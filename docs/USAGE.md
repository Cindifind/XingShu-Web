# 星枢工坊 · 网页版 使用文档

本文面向**使用者**，说明星枢工坊 · 网页版（XingShu-Web）怎么登录、开房、进房、打完整一局，以及预览模式、AI 调试页、协议版控制台和常见问题的处理。

- 接口细节见 [API.md](API.md)，项目简介见 [README.md](../README.md)。
- 页面由 Java 网关 `XingShu-WebServe` 托管；前端构建产物默认挂在 `/app/` 下。

---

## 1. 访问入口

### 1.1 页面地址

由网关托管时（`http://<网关地址>/...`）：

| 页面 | 地址 |
| --- | --- |
| 网页网关与开房控制台 | `/`、`/app/`、`/app` |
| 网页实时对局棋盘 | `/play.html`、`/app/play` |
| 协议版控制台（单文件） | `/console` |
| 协议版控制台（拆分版） | `/console-live/` |

> 站点根目录静态托管（`npm run build:root`）时没有 `/app/` 前缀，对局页地址是 `play.html`。页面之间会自动跳转，正常使用时只需要记住控制台入口。

### 1.2 顶部导航栏

每个页面顶部都有统一的导航栏：

- **网关开房**：开房、查房、加房（`GatePage`）
- **实时对局**：进入当前房间的棋盘与阶段面板（`PlayPage`）
- **地格预览**：以预览模式查看地图（`PlayPage?mode=preview`）
- **AI 协议调试**：整页的 AI WebSocket 调试台
- 右上角**账号按钮**：打开登录弹窗（AuthToken、一键上线、手机号登录、会话管理）
- 主题切换：**昼印白**（light）/ **暮星夜**（twilight），选择保存在本地
- 页脚显示网关连接状态：SSE 已连接 / 连接中 / 已断开（轮询兜底）

在页面之间跳转时，当前账号的 `key` 与 `apiBase` 参数会被自动带上。

---

## 2. 获取并绑定 AuthToken（登录）

网页的所有 `/api/**` 接口（包括登录本身）都要带 **AuthToken**。它是账号归属的唯一凭据，请像密码一样保管，不要发到公开群聊。

### 2.1 获取 AuthToken

- 在星枢 QQ 机器人中私聊发送「**趴网页**」获取网页用 AuthToken
- 或发送「**趴登录**」获取授权（用于「星枢授权一键上线」）

### 2.2 三种上线方式

点击右上角**账号按钮**打开登录弹窗，按提示操作：

1. **粘贴 AuthToken**：把拿到的 AuthToken 填进输入框并保存。之后请求统一带在 `X-Auth-Token` 头里，SSE 连接带在 `authToken` 查询参数里。
   - 也可以直接带 `?authToken=xxx` 打开页面：页面会采纳一次、写入 `localStorage`（键 `xingshu.authToken`）后自动从地址栏摘掉。
2. **星枢授权一键上线**（推荐，免密）：绑定 AuthToken 后点击该按钮，页面向星枢 Auth 换取多渠道游戏票据并直接上线，无需手机号和密码。
   - 返回的 `key` 可能是 `uid<uid>`（token 没有账号归属时）或手机号。
3. **备用：手机号 + 密码登录**：没有授权票据时使用。首次登录必须填密码（网关不在磁盘上保存凭据）；之后同进程内可不填密码续登。

登录弹窗里同时列出当前账号的会话（`key`、昵称、连接状态、所在房间等），并提供：

- **重连**：让网关重新连接游戏服务器
- **退出**：退出当前会话
- **删除会话**：停止并清除该会话的内存凭据

> 切换 AuthToken；退出登录、删除会话后，页面会清掉路由缓存并重新加载。

### 2.3 渠道标签

授权信息里会显示来源渠道：`STEAM_CN`、`TAPTAP`、`BILIBILI`、`WEGAME`、`PHONE_CN`、`XIAOMI`、`OPPO`、`VIVO`、`M4399` 等。

### 2.4 常见登录提示

| 提示 | 处理 |
| --- | --- |
| `未绑定 AuthToken：点右上角「登录」填写` | 填入有效 AuthToken 后刷新 |
| `首次登录需要密码` | 网关刚启动 / 会话已被清，把密码填上再登录 |
| `手机号不能为空` | 检查手机号是否填全 |
| `鉴权失败 401` | AuthToken 无效或过期（也可能被 403 清掉）——重新获取 |
| `AuthToken 归属 X，与路径账号 Y 不一致` | 切换了 token 但地址里还带着旧账号的 `key`，清掉 `?key=` 或重新打开入口 |

---

## 3. 网关开房控制台（GatePage）

打开「网关开房」页签（或 `/app/`），页面分为四块：

1. 顶部横幅：在线状态、当前房间、**刷新状态**、**预览棋盘**、**进入对局棋盘**
2. 左栏：**建房表单**
3. 右栏上：**当前房间状态卡**
4. 右栏下：**官方实时大厅查房卡** + **官方地格棋盘快速预览卡**

未登录时页面会显示登录卡（星枢授权一键上线 / 填写 AuthToken 两种入口）。

### 3.1 建房参数

| 参数 | 选项 | 说明 |
| --- | --- | --- |
| 模式 | 合作挑战(4) / 标准模式(1) / 激战模式(3) / 礼物大作战(7) / 幸运星争夺战(11) / 畸变组件(12) | 选择后下方地图列表只显示该模式可用的地图 |
| 地图 | 按模式联动 | 合作挑战默认 `82017 森秋幻境`；目前模式 4 只有森秋幻境能建房 |
| 难度 | 0 普通 / 1 困难 / 2 噩梦 / 3 疯狂 | 仅带难度的模式（合作挑战、畸变组件）显示；**PVE 模式网关会强制为 0** |
| 升星线 | 1 简单（15/30/50）/ 2 普通（20/40/60）/ 3 困难（20/40/70） | 仅带升星线的模式显示；PVE 模式网关会强制 `upgradePlan=5` |
| 思考时间 | 1 短 / 2 中 / 3 长 | 默认中 |
| 游戏速度 | 1 普通 / 2 快速 | 默认快速 |
| 标签 | 由模式决定（如「完成任务」「快速通关」「新手局」「高端局」） | 显示标签，默认无标签 |
| 房名 | 文本 | 留空用默认「模式名 · 地图名」；超过 36 字会被截断 |
| 密码 | 文本 | 留空 = 无密码房；超过 12 位会被截断 |
| 跳过剧情 | 复选框 | 仅对有剧情的关卡地图生效 |

点击 **创建房间**：成功后约 0.6 秒自动跳到实时对局页（`play`）。

> 提示：合作挑战（PVE）建房时难度与升星线会由网关自动校正为 `difficulty=0`、`upgradePlan=5`；不需要手动改，否则服务端会回 `10010 ConfigErr`。

### 3.2 当前房间状态卡

建房或进房之后，右栏会显示当前房间：

- 房间号、模式 · 地图、轮数、观战码（开局后）
- 玩家列表（昵称、英雄、准备状态等）
- 操作按钮：**准备 / 取消准备**、**开始对局**（带机器人开局）、**退出房间**、**打开棋盘**
- **跳过剧情**（在剧情窗口下发 `NotifyStoryC2S{index:0}`）
- 待处理事项列表（当前等待你回复的协议）

所有操作走 `POST /api/act`，网关按 `pending` 自动补 `info.sn`。

### 3.3 官方实时大厅查房

- **输入房号 + 密码**直接加入：房号必填，密码房要填密码（≤12 位）
- **模式标签切换**刷新房间列表（按模式分别查询大厅）
- 列表每项显示房间号、模式、地图、人数、是否有密码等，点 **加入** 即可

加入成功或开局成功后，约 0.6 秒自动跳到实时对局页。

> 列表项自带 `roomServerId`，前端会随 `joinRoom` 一起发送，这样跨服务器也能一次进房。手动输入房号时，网关会先查本服、再全模式列表兜底；仍搜不到说明房间可能已解散 / 已开局 / 房号错了。

### 3.4 官方地格棋盘快速预览

提供 7 张常用地图的快捷预览入口（打开对局页的预览模式）：

| 场景 Key | 地图 | 节点数 |
| --- | --- | --- |
| `Map_024` | 森秋幻境 | 56 |
| `Map_010` | 水乡古镇 | 56 |
| `Map_023` | 异变图书馆 | 42 |
| `Map_008` | 御魂庆典 | 65 |
| `Map_012` | 魔法学院 | 48 |
| `Map_016` | 幽魂暗巷 | 42 |
| `Map_005` | 樱花小镇 | 81 |

---

## 4. 网页实时对局棋盘（PlayPage）

### 4.1 URL 参数

| 参数 | 示例 | 作用 |
| --- | --- | --- |
| `key` | `?key=13800000000` | 会话 key（多账号）；不填用 token 归属账号 |
| `authToken` | `?authToken=xxx` | 首次打开时采纳并写入 localStorage |
| `apiBase` | `?apiBase=https://...` 或 `?apiBase=same` | 指定网关地址 / 同源 |
| `mode` | `mode=preview` | 强制进入预览模式 |
| `scene` | `scene=Map_023` | 预览地图场景（默认 `Map_023`） |
| `hero` | `hero=112`、`hero=130-max` | 预览时把 1 号演示角色换成指定英雄（`130-max` 带最大皮肤） |
| `pve` | `pve=1` | 预览时按 PVE 技能表展示 |
| `battle` | `battle=1`（配合 `mode=preview`） | 预览时直接打开战斗试玩 |

### 4.2 进入页面前的判断

- **真实对局中**（`game.state = 25`）：全屏棋盘（MatchArena）
- **已在房间里但未开局**：显示地图 + **房间阶段面板**（RoomPhasePanel）等
- **既没有真实棋盘也没在房间里**：自动进入**预览模式**

### 4.3 房间阶段面板（准备 / 选英雄 / 皮肤 / 加载 / 结算）

非对局阶段由阶段面板接管，所有按钮都走 `/api/act`：

| 房间状态 `state` | 界面 | 操作 |
| --- | --- | --- |
| 没有房间 | 还没有进房间 | 「去网关开房 / 加房」入口 |
| `0` / `1` 等待 | 房间信息 + 玩家 | **准备 / 取消准备**、**带机器人开局**（`start{isAddBot:true}`）、**退出房间**（`exitRoom{exitType:3}`） |
| `10` 选英雄 | 英雄卡片网格 | 点英雄**立即切换**（`chooseHero{heroId}`，别人已选的标「已选」）；**随机英雄**（`affirmHero{auto:true}`）；**确定英雄**（`affirmHero{auto:false}`）；退出房间 |
| `15` 选皮肤 / `20` 准备 | — | **确认皮肤**（`chooseSkin{heroId,affirmed:true}`）；`state=20` 时可点 **上报加载 100%**（`loadProgress{progress:100}`）→ 全员到齐进入 `25`；退出房间 |
| `30` 结束 | 赢家与用时（`gameFinish`） | 退出房间 |
| 其他 | 等待状态同步 | **同步房间**（`syncRoom`）、退出房间 |

面板上还会显示观战码（`watchCode`）与服务端最近一次拒绝原因（`lastError` 的 proto / err / msg）。

典型流程：**建房 → 准备（可带机器人直接开局）→ 选英雄 → 确定英雄 → 确认皮肤 → 上报加载 100% → 棋盘开局**。

### 4.4 对局界面构成

对局中（`state=25`）是一块全屏棋盘：

- **棋盘画布**：地格、角色、怪物、建筑；移动窗口中合法方向标为**粉色虚线圈**；技能 / 卡牌选择时合法目标高亮
- **手牌 Dock**：手牌、技能球、**主圆钮**、**快捷动作条**、用牌次数、手牌上限、快捷施法开关
- **底部 / 侧边面板**：地图、玩家详情、关键事件轴、待处理
- **顶部工具条**：「刷新」「图鉴预览 / 切回真实对局」「前往网关开房」「指令/协议」等按钮
- **战斗演出**（FightStage）：进入战斗时覆盖棋盘，展示双方血条、点数与出牌
- **遗物竞拍面板**（RelicContestPanel）：`relicContend` 出现时显示在选择区上方
- **商店 / 筹码面板**（MarketPanel）与 **待处理面板**（PendingPanel）
- **提示条**：发送失败、操作未生效（`lastError`，`11058` 会提示「当前无法使用这张牌，请确认距离和目标」）都会短暂显示

### 4.5 主圆钮（当前该做什么）

主圆钮按下面的优先级显示与执行，看它就能知道下一步：

| 优先级 | 条件 | 圆钮 | 动作 |
| --- | --- | --- | --- |
| 1 | 预览模式 | 试玩掷骰 | 本地演示移动（不连服务器） |
| 2 | 举起了手牌 | **打出！** | `useEffectCard`（战斗窗口里则是 `battleCard`） |
| 3 | 举起了技能 | **释放！** | `useEffectCard{useSkill:true, skillId}` |
| 4 | 战斗出牌窗口 | **出牌完毕** | `battleCard{cardUid:0}`（PVE 会显示剩余点数） |
| 5 | 有待处理 `AskBattleC2S` | **应战** | `askBattle{isBattle:true}` |
| 6 | 有待处理 `BattleChoiceC2S` | **闪避** | `battleChoice{dodge:true}` |
| 7 | 有待处理 `BattleThrowDiceC2S` | **战斗掷骰** | `battleDice` |
| 8 | 有待处理 `ThrowDiceC2S` | **掷骰子** | `throwDice` |
| 9 | 有待处理 `UseEffectCardC2S` | **移动!** | `useEffectCard{cardId:0}`（结束用牌窗口） |
| 10 | 移动窗口但没有可用方向 | **刷新方向** | 重新拉快照 |
| 11 | 有待处理 `MoveC2S` / `ChoiceDirectionC2S` | **点棋盘** | 点粉圈格选择方向（圆钮本身不可点） |
| 12 | 有其他待处理协议 | **待处理** | 打开待处理面板（面板有需要时也会自动弹） |
| 13 | 轮到自己（或没有当前行动者） | **掷骰子** | `throwDice` |
| 14 | 别的玩家行动中 | **等待** | 显示当前行动者 |

### 4.6 快捷动作条

按当前 `pending` 动态出现，常见的包括：

| 快捷按钮 | 发送动作 |
| --- | --- |
| **应战 / 不战** | `askBattle{isBattle:true/false}` |
| **闪避 / 硬抗** | `battleChoice{dodge:true/false}` |
| **战斗掷骰**、**炸弹骰**、**赌博掷骰** | `battleDice`、`bombDice`、`gambleDice` |
| **继续前进 / 停下** | `stopOrContinue{stop:false/true}` |
| **上报点数 N** | `throwDiceResult{point:N}`（N 取 `lastDice.point`） |
| **再走一次** | `moveAgain` |
| **`#nid · 格名`**（每个移动候选一个） | `move` / `choiceDirection` + `expectedSn` + `direction` |
| **结束用牌** | `useEffectCard{cardId:0}` |
| **触发事件** / **触发命运** | `triggerEvent` / `triggerDestiny` |
| **跳过剧情** | `pveStory{index:0, expectedSn}` |

战斗类按钮排在前面，避免「不应战 / 不闪避」把整局卡住。

### 4.7 手牌与技能

**出牌窗口**：服务端下发 `UseEffectCardC2S` 后（`data.cardId == 0` 表示可自由用牌），手牌 Dock 才允许操作；其他时候点牌会提示「现在不是出牌窗口」。

**举牌与打出**：

1. 点一张手牌 = **举起**（高亮，显示用牌说明）
2. 再点同一张 = 直接打出；或点棋盘/玩家选择目标后按主圆钮 **打出！**
3. 点别的牌 = 换一张；点空白或按取消 = 放下

**快捷施法**（Dock 上的开关，默认开启，选择保存在 localStorage 的 `xs_quick_cast`）：

- 开启时：单目标卡牌 / 技能点中**唯一合法目标**即直接发出；无需选目标的主动技能点击技能球直接发动；影子技能（11102）点影子直接发动
- 关闭时：一律「举起 → 选目标 → 按主圆钮确认」

**技能球**：显示主动技能与被动技能。主动技能在不可用时悬停会说明原因（被动自动生效 / 冷却剩余回合 / 等待自己的出牌阶段 / 技能已提交 / 本回合无法发动 / 可选角色或地块不足 等）。PVP / PVE / 潜能是三套技能 id，前端会按房间模式自动选对，网关在发出前还会再校正一次。

**特殊技能**：

- 需要消耗手牌的技能（如 11903 的选攻击/防御牌）：举起后在手牌里点选要消耗的牌，再释放
- 技能 11102：必须是场上仍在场的影子；点棋盘上的影子格，若一格有多个影子会在下方选择编号

**手牌上限**：Dock 上显示当前手牌 / 上限；超上限时一般由服务端下发 `AbandonCardC2S`，在待处理面板选择要弃的牌。

### 4.8 移动与方向选择

- 掷骰结算后，服务端下发 `MoveC2S` 或 `ChoiceDirectionC2S`
- 棋盘上**粉色虚线圈**的格子就是可走方向，直接点它即发送（自动带 `expectedSn`）
- 也可以点快捷动作条里的 **`#nid`** 按钮
- `MoveC2S` 在只有一个候选时前端会自动发出，无需点击；被服务端拒绝过（`11023`）或候选不止一个时改为手动选
- 使用方向类卡牌（方向抉择 20011、定向加速 20026）后，本次移动**允许选来路**，提示条会显示「方向卡生效，本次移动可选择来路」；方向卡使 `MoveC2S` 的 `forceDir=true`
- 如果没有可走方向，主圆钮变成「刷新方向」，点它重新拉取快照

### 4.9 战斗流程

战斗由四个协议阶段组成，每一步在棋盘上方（FightStage）和 Dock 都有对应按钮：

| 阶段 | 触发 | 操作 | 动作 |
| --- | --- | --- | --- |
| 1. 应战 | `AskBattleC2S` | 离开 / **战斗（FIGHT!）**，或快捷条「应战 / 不战」 | `askBattle{isBattle}` |
| 2. 出牌 | `BattleUseCardC2S` | 点手牌举起再点一次打出（或按主圆钮）；或 **出牌完毕 / 跳过出牌** | `battleCard{cardUid}` / `battleCard{cardUid:0}` |
| 3. 掷骰 | `BattleThrowDiceC2S` | **战斗掷骰** | `battleDice` |
| 4. 闪避 | `BattleChoiceC2S` | **闪避 / 硬抗** | `battleChoice{dodge:true/false}` |

战斗出牌规则：

- 攻击方只能出**攻击牌**，防守方只能出**防御牌**（出不了会提示原因）
- **PVP**：一场只能出一张牌；出过后 `battle.cardUseState` 置位，此时只能「出牌完毕」（再出牌会被服务端回 `11022`）
- **PVE**：按剩余资源点数出牌，一场可出多张；点数用完或牌的费用超过剩余点数时会提示（Dock 与主圆钮显示剩余点数）
- `cardUid` 是手牌的 `uniqueId`，不是卡牌模板 id

### 4.10 遗物 / 筹码竞拍（RelicContestPanel）

当快照里出现 `relicContend` 时显示：

- `stage=1` 选择：从候选遗物中选择（`contendSelect{expectedSn, relicId}`），再确认（`contendConfirm{expectedSn, relicId}`）
- `stage=2` 比点：展示各轮掷点结果（`rolls`）
- `stage=3` 分配：展示最终分配（`assign`），并已回写到玩家 `relics`
- 比点结束的 `RelicContendPkEndC2S` 由网关自动回执，无需操作

### 4.11 商店、PVE 商店与筹码（MarketPanel）

待处理协议为以下三种时自动弹出：

| 协议 | 界面 | 操作（动作） |
| --- | --- | --- |
| `ShopBuyC2S` 卡牌商店 | 货架（价格、折扣、是否已买） | 选下标购买（`shopBuy{idxs}`）；不选直接离开（`shopBuy{idxs:[]}`） |
| `PVEShopBuyC2S` PVE 商店 | 货架 + 队友 | 买卡（`pveShopBuy{buyCards}`）、转账给队友（`pveShopTransfer{assistPlayer}`）、关店（`pveShopClose`） |
| `SelectRelicC2S` 筹码 / 遗物 | 候选筹码（名称、品质、描述） | 选一个（`pveChip{relics, idx, lv, supLv}`）、不选（`pveChip{relics:[]}`）、刷新（`pveChipReroll`） |

> 商店的价格 / 折扣 / 已买状态来自服务端模板，界面只回填你选择的**下标**。

### 4.12 待处理面板（PendingPanel）

除了由手牌与棋盘直接处理的协议（`UseEffectCardC2S`、`ThrowDiceC2S`、`MoveC2S`、`ChoiceDirectionC2S`、`BattleUseCardC2S`、`BattleThrowDiceC2S`、`AskBattleC2S`、`BattleChoiceC2S`、`RelicContendC2S`、`RelicContendPkEndC2S`），其余待处理协议会弹出面板或归类到「待处理」。

面板会按协议显示中文标题和对应按钮（均走 `/api/act`）：

| 协议 | 界面操作 |
| --- | --- |
| `ThrowDiceC2S` / `BattleThrowDiceC2S` / `GambleThrowDicC2S` | 掷骰按钮 |
| `AskBattleC2S` | 应战 / 不战 |
| `BattleChoiceC2S` | 闪避 / 硬抗 |
| `BattleUseCardC2S` | 出牌完毕（`cardUid:0`） |
| `StopOrContinueC2S` | 停下 / 继续 |
| `TriggerDivinationC2S` | 选择占卜项 / 跳过（`id:0`） |
| `LandChoiceTargetC2S` | 多选目标 / 退出 |
| `PursuitC2S` | 选择追猎对象 |
| `AbandonCardC2S` | 自动弃牌 / 指定数量 / 勾选弃牌 |
| `PveHeroTalentUpC2S` | 选天赋（`roleId + talentId`） |
| `SelectMechanismC2S` | 是 / 否 |
| `SelectEventC2S` | 选事件（`events + idx`） |
| `MonsterPursuitC2S` | 选怪物 / 不追（`selectId:0`） |
| `BuyRelicC2S` | 买（`select:2`）/ 放弃（`select:0`） |
| `SelectCardC2S` | 选牌（`cardIds + idx`） |
| `StartGambleC2S` | 赌博（`isExec / guessCode`） |
| `LotteryChoiceC2S` | 抽奖（`num / vals`） |
| `MoveAgainC2S`、`ThrowDiceResultC2S` | 再走一次 / 上报点数 |
| `NotifyStoryC2S` | 剧情选项 / 跳过（`index:0`） |
| `UseQuickCardC2S` | 快捷用牌 / 跳过（`cardId:0`） |
| 其他 | **原始协议**兜底：JSON 编辑器（默认已填 `info.sn`），直接 `POST /api/send` |

顶部按钮「**指令/协议**」打开调试面板后，待处理列表会同时显示协议名，方便对照。

### 4.13 事件轴与玩家信息

- **关键事件轴**：显示最近日志（最多保留 320 条，按 `seq|t|msg` 去重），可按「全部 / 移动·掷骰 / 战斗·伤害 / 卡牌·商店 / 系统·异常」筛选
- **玩家详情**：点棋盘上的角色 / 玩家头像打开，显示英雄、血量、金币、手牌、技能、遗物、状态等；待处理选目标时也可在此直接选人

### 4.14 快捷指令与协议调试面板

对局中点击右上「**指令/协议**」展开输入框，支持：

| 输入 | 效果 |
| --- | --- |
| `roll` 或 `dice` | `throwDice` |
| `skip` | `useEffectCard{cardId:0}` |
| `end` | `battleCard{cardUid:0, expectedSn}` |
| `room` | `syncRoom` |
| `refresh` | 重新拉取快照 |
| `mv:<nodeId>` / `move:<nodeId>` | `move{direction}` |
| `dir:<nodeId>` / `cd:<nodeId>` | `choiceDirection{direction}` |
| 任意 JSON | 原样作为 `/api/act` 请求体发送，例如 `{"action":"useEffectCard","cardId":0}` |

---

## 5. 预览模式与试玩

### 5.1 何时进入预览

- 在导航栏点「地格预览」，或打开 `/app/play?mode=preview&scene=Map_023`
- 没有真实棋盘且当前不在任何房间时自动进入

预览模式下：

- 棋盘来自本地图鉴数据（`public/boards`、`xingshu/map-graphs`），不连服务器
- 演示角色：璐璐（112）、阿兰娜（103）、米米（108）、芬妮（102），分别站在合法出生点
- 主圆钮是「**试玩掷骰**」：本地随机掷骰并沿邻接表移动，只做演示
- 底部有试玩按钮：**战斗试玩**、**筹码选择**、**卡牌商店**、**合作商店**（不会消耗任何东西）
- 右上按钮：**图鉴预览**（进入预览）/ **切回真实对局**（有真实棋盘或房间时）/ **前往网关开房**

### 5.2 预览 URL 参数

```text
/app/play?mode=preview&scene=Map_023&hero=112&pve=1
/app/play?mode=preview&battle=1&scene=Map_024
/app/play?mode=preview&hero=130-max
```

| 参数 | 说明 |
| --- | --- |
| `mode=preview` | 强制预览 |
| `scene` | 地图场景 Key（默认 `Map_023` 异变图书馆） |
| `hero` | 指定 1 号演示角色英雄 id；`130-max` 使用最大皮肤 |
| `pve=1` | 技能球按 PVE 技能表展示 |
| `battle=1` | 打开战斗试玩（需配合 `mode=preview`） |

切换预览地图时演示棋子会自动挪到该图的合法出生点，演示日志重置。

---

## 6. AI 协议调试页

顶部导航的「**AI 协议调试**」是整页调试台，直接连接 `ws://<host>/api/ai/ws?key=<key>&authToken=<token>`：

- 底部输入框可发送任意 AI 指令（语法见 [API.md 8.3](API.md#83-ai-指令语法xingshu-ai2)），例如 `help`、`rooms:4`、`dice`、`mv:15`、`buy:all`、`bc:0`
- 右侧记录帧日志（`turn` / `ack` / `error` / `ping` 等），可 **重连**、**清空**
- 顶部展示服务端下发的 `help` 指令说明
- 下方列出 `/api/illegal` 最近 12 条非法操作记录（含拦截原因与上下文摘要）

适合排查「为什么这条动作被拒绝」「当前服务端认为我能做什么」：每次 `turn` 的 `options[]` 就是全部合法动作，`error` 回包也会附带 `options`。

---

## 7. 协议版控制台（console/）

`/console` 与 `/console-live/` 是脱离游戏客户端的 Python 网关时代的「协议版」整合页（网关/登录 + 对局同页，由网关托管，**不要双击本地 html 打开**）：

- `/console`：单文件快照（子页面内嵌），适合分发
- `/console-live/`：拆分版，读 `console/live/pages/gate_ui.html` 与 `play_ui.html`，改完刷新即生效

子页面：网关/登录（账号密码登录、accessToken 续登、5 秒心跳保活、运行日志）与对局（建房、准备/开始、掷骰、移动、战斗、PVP/PVE）。所有接口同样需要 AuthToken，在页面里填一次即可（存在同一个 `localStorage`）。详见 [`console/README.txt`](../console/README.txt)。

---

## 8. 主题与本地记忆

| 存储键 | 内容 | 说明 |
| --- | --- | --- |
| `xingshu.authToken` | AuthToken | 登录后写入；切换 token / 退出时清理 |
| `xs_atelier_theme` | `light` / `twilight` | 昼印白 / 暮星夜 |
| `xs_quick_cast` | `1` / `0` | 快捷施法开关（默认开启） |

---

## 9. 本地开发

环境要求：Node.js 20+、npm。

```bash
npm ci
npm run dev        # http://localhost:5173
```

- 开发服务器默认直连服务发现返回的公网网关；`vite.config.ts` 另把 `/api`、`/xingshu` 代理到 `https://astral.muqingxi.com:33221`（含 WebSocket）作为兜底
- 想强制指定后端：
  - URL 加 `?apiBase=https://你的网关`，或 `?apiBase=same` 走同源
  - 或构建/启动时设置环境变量 `VITE_API_BASE`
- 预览模式可以完全离线看棋盘：`http://localhost:5173/play.html?mode=preview&scene=Map_024`

构建与部署：

```bash
npm run build       # 输出到 app/，base=/app/，给 Java 网关托管
npm run build:root  # 输出到 app/，base=/，给站点根目录静态托管
npm run preview     # 本地预览构建产物
```

`npm run build` 会先跑 `tsc --noEmit` 类型检查。`app/` 不入库。

---

## 10. 常见问题（FAQ）

**Q1：页面一直显示「未绑定 AuthToken」，什么数据都没有？**
点右上角账号按钮填写 AuthToken 并保存（或带 `?authToken=xxx` 打开一次）。没 token 时页面不会发任何请求。

**Q2：顶栏/页脚显示「网关 SSE 已断开，轮询兜底」？**
SSE 连续 30 秒无信号（包括 `ping`）时前端会标记离线并自动重建连接，期间用 `GET /api/game` 低频兜底，通常会自动恢复；若一直不恢复，检查 AuthToken 是否失效，或点登录弹窗里的「重连」。

**Q3：被挤下线了怎么办？**
同一账号在别的客户端登录会收到 `10020`，网关**不会自动恢复**连接。在登录弹窗里「重连」，或退出后用正确账号重新上线。

**Q4：关掉页面后房间还在吗？**
观察者全部断开后，网关会立即断开游戏连接但不退房；**60 秒**内重新打开页面会自动恢复连接，超过 60 秒服务器会主动退房。

**Q5：合作挑战（PVE）建房后报 `10010 ConfigErr`？**
PVE 建房只接受 `difficulty=0` 且 `upgradePlan=5`（`createRoom` 网关已经强制校正）。如果仍出现，确认用的是最新版网关。

**Q6：加房提示「在服务端搜不到」？**
房间可能已解散、已开局，或房号记错。先在「官方实时大厅」按模式刷新列表，直接点列表里的「加入」（会带 `roomServerId`）；密码房需要填对密码。

**Q7：提示「现在该处理 X（sn=N），不是 Y」或「现在没有待处理的 X」？**
服务端当前等待的协议与你点的不一致。看主圆钮 / 待处理面板，或打开「指令/协议」面板查看当前 `pending`；掷骰类动作有前置闸门，必须先把当前 pending 处理掉（例如先用 `useEffectCard{cardId:0}` 结束用牌窗口）。

**Q8：操作被拒（提示「操作未生效 · …」）怎么排查？**
① 提示条会显示服务端 `msg` / 错误码；② 打开「AI 协议调试」页看 `/api/illegal` 最近记录；③ 或在接口层拉 `GET /api/illegal?limit=20`（含被拦时前后各 5 条日志/帧），必要时下载 `/api/illegal.zip`。常见错误码见 [API.md 11.2](API.md#112-服务端错误码gamelasterror)。

**Q9：手牌 / 商店 / 选人卡住了？**
点右上「刷新」重新拉快照；还在房间阶段时可按「同步房间」（`syncRoom`）。待处理面板里没有对应按钮时，会提供「原始协议」JSON 兜底（`POST /api/send`）。

**Q10：为什么点手牌没直接打出去？**
点第一下是「举起」，再点同一张或按主圆钮「打出！」才会真正发送；也可能是当前不是出牌窗口（主圆钮显示「移动!」或「等待」），或目标不合法（看棋盘高亮与提示条）。

**Q11：`/console` 打不开或页面全是「未登录」？**
`/console` 由网关托管，必须通过 `http://<网关地址>/console` 访问；页面内请求是根相对路径 `/api/...`，`file://` 打开会被浏览器拦截。

**Q12：页面打不开，返回一段「React 前端还没构建」？**
网关的 `static/app/` 里没有构建产物。在本仓库（`static/`）执行 `npm ci && npm run build` 后重新打包/重启网关。

---

## 11. 速查表

### 11.1 房间状态

| `state` | 文案 | 说明 |
| --- | --- | --- |
| 0 | 无 | 不在房间 |
| 1 | 等待 | 房间内等待准备 / 开局 |
| 10 | 选英雄 | 选人阶段 |
| 15 | 选皮肤 | 确认英雄皮肤 |
| 20 | 准备 | 上报加载进度 |
| 25 | 游戏中 | 棋盘对局 |
| 30 | 结束 | 结算，可退出 |

### 11.2 建房默认值（前端表单）

| 参数 | 默认 |
| --- | --- |
| 模式 | `4`（合作挑战） |
| 地图 | `82017`（森秋幻境） |
| 难度 | `0`（普通） |
| 升星线 | `1`（简单 15/30/50；PVE 由网关校正为 5） |
| 思考时间 | `2`（中） |
| 游戏速度 | `2`（快速） |
| 标签 | `0`（无标签） |
| 跳过剧情 | 勾选（仅对有剧情地图生效） |

### 11.3 高频动作速查（`POST /api/act`）

| 场景 | 请求体 |
| --- | --- |
| 建房 | `{"action":"createRoom","mode":4,"mapId":82017}` |
| 加房 | `{"action":"joinRoom","roomId":123456,"roomServerId":3,"password":""}` |
| 准备 / 取消 | `{"action":"ready","isReady":true}` |
| 开局 | `{"action":"start","isAddBot":true}` |
| 退房 | `{"action":"exitRoom","exitType":3}` |
| 选英雄 | `{"action":"chooseHero","heroId":112}` |
| 确定英雄 / 随机 | `{"action":"affirmHero","auto":false}` / `{"action":"affirmHero","auto":true}` |
| 确认皮肤 | `{"action":"chooseSkin","affirmed":true}` |
| 上报加载 | `{"action":"loadProgress","progress":100}` |
| 掷骰 | `{"action":"throwDice"}` |
| 结束用牌窗口 | `{"action":"useEffectCard","cardId":0}` |
| 打出手牌 | `{"action":"useEffectCard","cardId":20001,"cardUniqueIds":[uid],"targetIds":[],"targetNodeIds":[]}` |
| 放技能 | `{"action":"useEffectCard","useSkill":true,"skillId":11201,"expectedSn":34}` |
| 移动 / 选方向 | `{"action":"move","direction":15,"expectedSn":34}` / `{"action":"choiceDirection","direction":15}` |
| 应战 / 不战 | `{"action":"askBattle","isBattle":true}` / `{"action":"askBattle","isBattle":false}` |
| 战斗出牌 / 完毕 | `{"action":"battleCard","cardUid":uid}` / `{"action":"battleCard","cardUid":0}` |
| 战斗掷骰 / 闪避 | `{"action":"battleDice"}` / `{"action":"battleChoice","dodge":true}` |
| 停下 / 继续 | `{"action":"stopOrContinue","stop":true}` / `{"action":"stopOrContinue","stop":false}` |
| 商店买 / 离开 | `{"action":"shopBuy","idxs":0}` / `{"action":"shopBuy","idxs":[]}` |
| PVE 商店关店 | `{"action":"pveShopClose"}` |
| 选筹码 / 刷新 | `{"action":"pveChip","relics":[50001],"idx":0}` / `{"action":"pveChipReroll"}` |
| 买遗物 / 放弃 | `{"action":"buyRelic","buy":true}` / `{"action":"buyRelic","buy":false}` |
| 跳过剧情 | `{"action":"pveStory","index":0,"expectedSn":sn}` |
| 同步房间 | `{"action":"syncRoom"}` |
| 退出登录 | `POST /api/logout` |
| 重连 | `POST /api/reconnect` |

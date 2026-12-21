# T-003 基准场景目录与质量标注

版本：1.0
审查基线：openVaim 1.6.2，提交 `6daa4c30`，场景构建结果 119 个场景，`node scripts/build-scenarios.mjs` 生成的 `app/training-set.json`。

本目录只把经过目录源码审查、并且指标口径与 T-002 模型一致的场景送入基准测试。候选场景可以保留在目录中，但 `reviewed=false` 时不能被 `selectBaseline()` 选中。

## 1. 目录字段

| 字段 | 约束 |
| --- | --- |
| `ability` | `placement`、`tracking`、`duel`、`preaim`、`movement` 五项能力之一 |
| `file`, `shareCode`, `sceneHash`, `mapId`, `type` | 来自 `scenarios/*.json` 和构建产物；缺失时不能作为基准版本 |
| `version` | 场景目录版本；场景内容或质量规则变化时递增 |
| `goal`, `targetProfile` | 明确动作目标和目标行为 |
| `difficulty`, `scoring`, `weapon`, `durationSec`, `playerMovable` | 固定测试条件 |
| `metric`, `unit` | 主要指标及单位；已准入项仅用模型支持的口径；候选允许注明待支持指标 |
| `reviewed` | 本地审核标志；false 的候选只能展示 |
| `digest` | 构建后 `scene.doc` 的 SHA-256，用于防止场景正文被静默替换 |
| `limit` | 明确不能由该场景推断的内容 |

`sceneHash` 是上游场景版本，`digest` 是本地构建正文校验。两者都必须匹配；只有 `shareCode` 不能证明场景内容相同。

## 2. 五项能力目录

| 能力 | 初测/复测候选 | 主要条件 | 主指标 | 审核状态和缺口 |
| --- | --- | --- | --- | --- |
| 定位与急停首发 (`placement`) | `haven-c-long-attack-easy.json`，C Long 固定点位 | 60 秒，Vandal，clicking，玩家可移动，固定目标不移动不开火 | 命中率（%） | **已审核**。适合固定点位命中基线；只能报告按枪命中，不能把结果解释为停稳后首发或急停质量 |
| 跟枪与连续目标切换 (`tracking`) | `bot-tracking.json` | 60 秒，Vandal，tracking，玩家不可移动，横移目标，targets invincible | 覆盖率（%） | **候选，未审核**。该场景明确是 `trackNoFire`，且当前目录缺少完整稳定的场景版本信息；暂不进入基准。目标切换没有独立、可比较的切换标记 |
| 对枪情境反应 (`duel`) | `creator-sunset-lower-mid-hold-against-peekers.json` | 60 秒，Vandal，clicking，玩家可移动，Bot 横移并射击 | 命中率（%） | **已审核**。可观察承伤、结束原因和命中率；不把它命名为见敌反应时间或真实回合胜率 |
| 预瞄 (`preaim`) | `ascent-a-main-attack-pre-aim-easy.json` | 60 秒，Vandal，Ascent A Main，指定进攻路线和固定 Bot 点位 | 相遇角差（度） | **候选，未审核**。当前模型没有保存原始 preaim encounters，地图头线和可见时序尚未校准，不能进基准趋势 |
| 移动与射击配合 (`movement`) | 暂无合格候选 | 需要隔离移动、急停、开枪时角色速度和目标命中关联 | 移动散布分量（度） | **缺口**。现有 shooting error 只能表示视角/弹道误差，不能替代角色速度；不强配现有场景 |

`placement` 与 `duel` 的候选有初测和复测的同一版本来源。`tracking` 和 `preaim` 记录了候选场景和明确缺口，`movement` 明确没有合格场景；三者不会被自动推荐为基准。

### 2.1 目录 v1 的审查证据

| 源文件与作者 | 地图 / 类型 / 难度 | 分享码 / 上游 sceneHash | 源文档依据 |
| --- | --- | --- | --- |
| [Haven C Long](../scenarios/haven-c-long-attack-easy.json) · uncs | triad / aim / easy | `6973bd707a594514` / `e08d9d689f9c3a43` | 17 个 fixed 出生点；模板仅有 respawn，mode=never。允许移动，不控制玩家是否急停 |
| [Sunset Lower Mid](../scenarios/creator-sunset-lower-mid-hold-against-peekers.json) · openVaim | juliett / hold / hard | `05b7da6c9f364aac` / `649e76d562137f64` | 9 条 cross + shooter 配置，非 9 个同时目标；按射手难度分级，死亡结束。出生及射击存在时序波动 |
| [Bot Tracking](../scenarios/bot-tracking.json) · Tracking Room | 空场 / basic / standard | `b07c4a1e8d2f0612` / 缺失 | 单目标 7 米横移，速度 5.4 米/秒，启用 trackNoFire、trackMs；standard 为目录描述，未校准 |
| [Ascent A Main](../scenarios/ascent-a-main-attack-pre-aim-easy.json) · uncs | ascent / aim / easy | `8bc169307d5a99cd` / `02b6002f15c15fea` | 14 个点位；描述说不还击，但模板有 shooter，需验证运行时行为 |

两项准入场景均按 `hits / shots × 100` 计算，枪数为零或缺失不计。对枪只测情境下准确性。待支持的跟枪覆盖率为 `covered / frames × 100`（有效 fire tick 大于零），不能用加权毫秒分代替；预瞄看排除 skip 后的 `totalDeg`，移动散布为总散布减射击分量。详见 [字段来源](personal-coach-data-audit.zh-CN.md) 和 [趋势条件](personal-coach-model.zh-CN.md)。

## 3. 基准准入

`app/personal-coach-scenes.cjs` 是唯一准入实现。一个初测或复测候选必须同时满足：

1. 目录条目 `reviewed=true`，主要指标为已支持的 `accuracy`，计分规则为 `clicking`。
2. `training-set.json` 中有且只有一个相同 `shareCode` 的 item，`sceneKey`、地图、类型和启用状态匹配。
3. 构建后的 `scene.doc` 是 JSON 字符串，SHA-256 等于目录中的 `digest`，上游 `sceneHash` 也匹配。
4. 返回 `scene` 版本记录和 `conditions` 条件要求（Web、Vandal、60 秒、目标行为）。`matchesReview` 复核记录和这四个条件，不能替代对实际运行快照的核验。
5. 复测必须传入与初测相同的 `scene` 记录；不接受只匹配名称或分享码的复测。

未列入本地目录的场景不能凭外部 `reviewed` 标志获得准入。未审核候选返回 `not-reviewed`，缺口返回 `no-scene`，源数据或正文变化返回 `scene-changed`。

## 4. 质量边界

- `haven-c-long-attack-easy` 的固定目标可用于命中率；它不提供角色移动状态，所以诊断不能写成“急停良好/不良”。
- `creator-sunset-lower-mid-hold-against-peekers` 的 Bot 会射击，模型 v1 保存命中、枪数和结束原因，未保存承伤或闪光明细；`accuracy` 不代表真实对枪胜率。
- `bot-tracking` 的 `trackNoFire=true`、`targetsInvincible=true`，主指标应是 coverage。由于当前 T-002 模型只纳入已验证的 accuracy 趋势，暂不准入。
- `ascent-a-main-attack-pre-aim-easy` 有 preaim 目标路线，但没有被 T-002 模型持久化的原始 encounters 和地图标定证据，暂不准入。
- 移动场景必须同时证明开枪事件、角色速度、目标命中关联和固定条件；任何只提供 movement spread 的场景都只能是候选。
- 场景作者、社区 play count、排行榜位置和名称中的 `Easy/Hard` 不能替代审核证据。难度是条件字段，不是质量结论。

## 5. 验证

`app/personal-coach-scenes.cjs` 不读取真实玩家数据，也不写入存储。`scripts/test-personal-coach-scenes.cjs` 验证：

- 已审核的 placement/duel 场景能通过初测和同版本复测；
- tracking/preaim/movement 分别被标为未审核或缺口；
- 未审核、哈希改变、场景正文改变、复测版本不同和重复场景都会拒绝；
- 所有返回结果都包含固定条件和主指标，方便 T-004 记录评估快照。

首次检出无需预先生成训练集，测试直接读取受版本控制的场景。运行时只向 `selectBaseline` 传入本机构建的训练集。T-004 在初测和复测开局前必须调用该入口，结算时核实条件并记录实际快照。模型 v1 中的 `reviewed` 仅是历史快照，不能单独作为开局授权。实际设置、难度覆盖、辅助或引擎变更均须单独核实。本次审查不包含真人实测、跨轮稳定性或教学效果校准。

## 6. 评审记录（2026-12-21）

**结论：通过。** 目录只放行两个有明确命中率口径的 Web 场景。其余三项保留待审原因或缺口。

| 验收项 | 判定 | 证据 |
| --- | --- | --- |
| 五项初测与复测覆盖 | PASS | §2 列明两项准入、两项待审、一项缺口；构建产物验证两项同版本复测 |
| 目标、难度、条件、版本与指标 | PASS | §2.1 校对原文件、作者、规则、行为、摘要及指标依据 |
| 未审场景禁止准入 | PASS | 专项覆盖外部标记、改动正文、缺失与重复、版本不符、条件变更及不支持的指标 |
| 构建校验 | PASS | `npm --prefix app run check` 校验 119 个场景；`node --test scripts/test-personal-coach-scenes.cjs` 7/7，`npm --prefix app test` 90/90（含专项） |

质量检查：字段沿用模型命名；目录条目冻结，注释和文档区分源版本与本地摘要；按能力检索、小范围校验；只读本地数据，拒绝未经核对的候选。P0 无阻塞。P1 在评估流程接入准入和快照核验。P2 实测后再校准难度。门禁通过，仅解锁 T-004。

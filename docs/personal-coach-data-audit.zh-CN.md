# T-001 训练数据能力审计

基线：openVaim 1.6.2，`d803042273554baf6bc2522057ec1ebb052de238`。范围为 Electron 工坊训练，单独说明独立 native 的差异。本次是静态代码审计，未验证设备时延、跨引擎数值一致性或地图标定精度。

## 1. 从生产代码到历史记录

下文 W 指 `app/site/next/js/OkAdunfX.js`：855 行 `av/mv` 统计每 tick，976 行完成回合，53 行 `cp/lp/ip/up/Dc` 处理目标、指标和计分，978 行 `Ks/aimRecordQuiet` 分别处理正常结算和自动重开。压缩文件按函数名检索。N 指 `native/engine/sim/src/drill_round.cpp`；类型见 `native/engine/sim/include/av/sim/drill_round.hpp:264-351`。

native 的 `native/apps/client/frame_loop.cpp:1652-1766` 把结果发给 `app/native-round.js:77-98`，由 `app/site/local/native-game-bridge.mjs:46-89,314-349` 转成 W 的回调参数。宿主模式走页面历史。下表“摘要”指 W 引入的 `Ll`，实际是 `base/next/js/BZb782s6.js:8` 的 `xe()`（导出名 `w`），其余字段除另有注明仅供当轮使用。tick 为 1/128 秒，百分比为 0 至 100。可选字段缺失、分母为零时教练标记不可测，不能照抄页面兜底值。

| 字段 | 生产与单位 | 消费和保留 |
| --- | --- | --- |
| `time/duration`, `configuredDuration`, `endReason`, `playerDied`, `fell` | W `av` 用 tick 换秒；N 3901-3921 用 elapsed，时限来自规则。结束枚举 `cleared/died/time`；布尔死亡在桥中优先，跌落未单列入摘要 | `webOutcome` → 摘要 `end`、`seconds`（秒，四舍五入两位）。限时结束是否成功由场景定义 |
| `shots`, `hits`, `accuracy` | W `av` 排除 isoOrb，按枪计命中；N 1606-1696 有命中即本枪计一次。native `hit_rate()` 为 0 至 1，W `up` 重算 hits/shots × 100 | 摘要存百分比及可空枪数，不存 hits；零枪页面也可能显示 0，不可反推精确计数 |
| `humanoidHits`, `headshots` | W `av` 按人形命中及头部命中计次；N 1682-1693 看主弹着点。结果页头部命中占比用二者相除 | 摘要同名 `headshots` 来自 `kills.filter(headshot)`，是爆头击杀数或 null；只能配击杀数算爆头击杀占比 |
| `kills`, `targetsTotal`, `killFeed`, `killer`, `layout` | W 976、N 771、1097-1101、消息 1716-1738。计数或空；击杀带 tick、目标、模板、爆头标志和 x/z（米），桥转 `at` 秒；终局位置给地图 | `webOutcome/webLayout` → 摘要 `killed/total` 及可选 `killedBy/killedById`，不存时间线。tracking 计分器的 kills 固定 0，不能代替 outcome |
| `killLog`, `expired`, `expiredPenalty`, `score` | W `av/Dc`、N 1097-1117、3923-3940。目标 ID 为 `targetId` 或 `id`；自上次击杀以来失误数 `missesBefore` 按 0/1/≥2 分档。空场 `reactionTicks` 为出生到击杀与距上次击杀的较短者；可加奖励、扣过期数 × 罚分 | 摘要为页面取整分。桥重算时 `expiredPenalty` 固定 0，可能与 native 原分不同。失误数不等于该目标枪数，奖励时间不等于见敌到首枪 |
| `frames`, `covered`, `coveredHead`, `trackingZones`, `trackPct`, `trackMs` | W `av/Dc`、N 3769-3794、3923-3936。跟枪且 fire 生效的 tick、覆盖 tick、分区头部 tick；后三个开关为布尔 | `up.coverage` = covered/frames × 100。计分可为按配置时长的加权百分比、加权毫秒或规则分，摘要只存 score。无枪模式不拿 accuracy 代替覆盖率 |
| `path`, `jerk`, `smoothness` | W `av` 与 `drill_record.hpp:274` 累加输入增量长度及相邻长度变化；`up` 用 path/(path+jerk) × 100 | 当轮平滑度；静止可返回 100，不代表跟枪好 |
| `enemyShotsFaced/Hit`, `damageTaken`, `healthLeft`, `flashesFaced/Blinded`, `flashBlindSeconds` | W `av`、N 1741-1748、2867 附近及消息 1675-1684。敌方射击/命中和受闪次数、伤害/生命点、致盲秒数 | 结果页；摘要 `damage` 为取整承伤，缺失可被置零。无法据此求输出伤害或反闪输入时间 |
| `lives` | W `cp`、`native/engine/sim/src/drill_record.hpp:135,301-417`。按 `actorId + bornTick` 区分生命；`seenTick/killTick/killFromTick` 可空。命中可补记 seen，未命中按附近已见目标估算归属；跟枪跳过 | `ip` → 摘要 `avgKillTime` 为有效 (killTick−killFromTick) 的平均毫秒，起点受上次击杀和可见/出生时间限制；`firstShotHitRate` 仅以非空 `firstHit` 为分母。`secondHit` 用于首枪未中后的补枪率；摘要无分母和逐枪 ID |
| `firstMoving`, `approach` | W `cp/lp`、`drill_record.hpp:62,339-359`。可空布尔值看近期视角角速度与目标角半径；接近段含 `amplitudeDeg/radiusDeg/stopAlongDeg`（度）、`stop`（over/under/on）、`straightness`（比例） | `ip` 只对有效接近段算过冲/欠冲率与路径效率。仅 `overshootRatio` 进摘要。`movingShotRatio` 表示首枪时视角仍在转动，不能判断角色移动 |
| `spreadDeg/firingDeg`, `shootingErrors` | W 976、`app/main.js:402-403,1268-1269` 注入 shot 钩子；N 1608-1611、头文件 296-308 生成 tick、movement、firing（度）。移动分量为总误差减截断后的射击分量 | `app/shooting-error.js:16-39,130` 内存环形图最近 30 枪，切换回合重置；`app/movement-hud.js:218-246` 按 0.02° 及按键时间估计。缺 firing 时图可显示零移动。native 消息有数组，`webResult` 不转发该数组；摘要无逐枪数据 |
| `preaim` | W `mv`、`native/engine/sim/src/drill_preaim.hpp:190-235,426-446`。相遇 `actorId/bornTick`、`at` 秒、`from/enemy` 坐标、`totalDeg/verticalDeg/horizontalDeg` 度、`hitMs` 到首次命中的毫秒或空。排除 `skip`（blind/busy/together/air） | 相遇时以视线与目标头部方向计算角差；`spans/route` 为时段和路线，`countedSeconds` 有效秒数，`ok/low/high` 是比例。`Dc2Dm9E6.js:2 bp/oi` → W `Ks` 仅相应类型可附 `preaimFit`（百分比）、`preaimScore`（分）、`preaimAided`（布尔），无原始相遇 |

## 2. 五项初测能力映射

| 能力 | 现有可算 | 可由回放或事件推导 | 缺失或禁止诊断的内容 |
| --- | --- | --- | --- |
| 定位与急停首发 | 非跟枪首发命中、击杀耗时、按有效清场轮数计算完成率 | 时间线可算相邻击杀间隔；单目标可人工核对枪序 | 多目标每目标枪数和停稳后首发须补逐枪归属及速度。shot tick 没有目标 ID |
| 跟枪与连续目标切换 | 跟枪覆盖率、实际射击命中率。非跟枪子测可算有效接近段过冲率、路径效率、补枪率 | 击杀次序和粗略相对位置、相邻目标击杀间隔 | 有效输出伤害、跟枪中单目标完成时间、转移后首发及回拉次数须补目标分段和轨迹 |
| 对枪情境反应 | 同规则清场率、场景耗时、承伤、闪光计数、结束原因 | 独立单目标可估 seen 到下一枪间隔，不能证明首次看见或因果 | 通用胜率需定义胜负；精确对枪起止、反应至首发、失误归因需补事件或人工标注 |
| 预瞄 | 相遇角差、至首次命中耗时；非跟枪可按目标生命核对首发与击杀耗时 | 路线和高度分段辅助复核 | 出现前偏差、首次修正量需补可见前视角；hitMs 不等于首发时间 |
| 移动与射击配合 | 逐枪散布分量、有效枪中超过指定散布阈值的比例 | 相邻位置差可估区间平均速度 | 瞬时速度、真实移动开火比例及停稳后首发须补速度与目标命中关联 |

## 3. 回放、逐枪数据和本地保存

- Web 结果完成时调用 `roundTimeline.finish()`，`app/site/local/round-timeline.mjs` 每 13 tick（约 9.8 Hz）采样玩家位置/朝向、可见敌人、击杀和开枪 tick；数组只在内存存在，下一回合 `reset()` 会清空。native bridge 在结果页把 `m.replay` 注入 timeline sink，但没有把它写入 `al-workshop-runs-v1`。
- Web 摘要由 `base/next/js/BZb782s6.js:8` 的 `xe()` 生成并由 `Dc2Dm9E6.js:2` 校验写入 `al-workshop-runs-v1`，最多 300 条。记录按 `shareCode`、`sceneHash`、`type` 和 `mapId` 关联场景；删除为 `deletedAt` 软删除，读取端过滤它。记录不含 `hits` 原始计数、逐枪误差、lives、完整预瞄相遇、replay 或设置快照。
- 独立 native（非 Electron 宿主，见 `frame_loop.cpp:1788-1798`）训练历史由 `native/engine/sim/src/drill_history.cpp:175-188,261` 使用 `%APPDATA%/AimVal/drills.sqlite3`。`runs` 表保留 drill、rank、score、time、kills、shots、hits、errors、end_reason；这不是完整回放存储。该 SQLite 读写/迁移没有被 Web workshop 摘要引用。
- native `DrillSession::save_run()`（`native/apps/client/drill_session.cpp:1354-1377`）把版本、规则、场景文档、输入和事件写入 `AIMVAL_RECORD_DIR`。`app/native-round.js:22-35,98` 默认将其放入用户数据 `runs`，桌面桥只保留最新 30 个并删除更旧文件；它主要用于排行榜 Watch，不和 workshop 摘要建立稳定外键。run JSON 是本地最完整的输入/事件记录，但不是教练历史 API。
- 应用存在 `app/backups.js:1-18,150-156` 的整份 Chromium 存储备份、恢复和导出入口，默认保留 10 次启动备份；这不是按回合导出的稳定格式，也不覆盖 native run 目录。教练功能若要导出或删除，必须定义自己的记录范围和 native 文件处理。
- `aim-local-result`（`app/site/next/js/Hwnlm6zD.js:15`）只在回合结束派发即时摘要。`eligible` 会因 `settingsDirty`、暂停计时、preaim/aim aids、tunables 或 unranked 条件而为 false；这些回合不能静默并入基线。

- 时间线 v1（`round-timeline.mjs:26-114`，`frame_loop.cpp:1740`）的 `sampleTick` 索引玩家 x/z（米）、yaw（弧度）及按 `enemyStart` 分段的敌人 id/x/z，`shots` 只有 tick，`kills` 为 tick/id/x/z。少于两帧返回空，`webReplay` 仅接收 v1，自动重开可绕过回放展示。
- `drill_session.cpp:936,1327-1352,1552` 的输入录像含 doc、规则、装备、每 tick 输入、事件和结果子集，不含完整逐枪命中表。`set_playback` 读取 inputs；`frame_loop.cpp:1755` 仅比对分数、击杀、命中和枪数，不保证跨版本重现。`app/native-round.js:334` 最近文件引用有效 15 分钟，不是文件寿命。`app/main.js:1800-1818` 可能上传符合条件的 native 前十录像，教练不得把此路径视作离线存储。
- `Hwnlm6zD.js:11-17` 将 `record/source/eligible` 交给 `app/community-workshop.js:1749` 和 `app/match-lobby.js:37` 等消费者，观战跳过保存。`eligible` 不入摘要，也不能代替 native `unranked`。`Dc2Dm9E6.js:2` 的 Hs 兼容旧首发字段；`ChJ6FlD4.js:31` 调用 softDeleteRun。软删除不擦除备份、累计时长或录像。独立 SQLite 的 `errors` 读写见 `drill_history.cpp:412-458`，不能假设其有 300 条上限。
- 摘要 `id/name/shareCode/sceneHash` 为字符串，`createdAt` 为时间戳毫秒，`type/mapId` 可空。`app/playlist.js:536-541,563-570` 用候选代码与时间挑最新记录，保留 200 条列表汇总，无逐轮 ID、参数快照或计划版本。`app/enemy-rank.js:139` 会添加段位后缀，`app/drill-shuffle.js:6` 随机化可沿用原 hash，W 的 pw 分支可为空 hash，均须另核对条件。

## 4. 跨模式比较边界

同一 `shareCode`、`sceneHash`、场景类型/地图、规则版本、武器和目标条件、引擎模式以及设置快照，才是可连接趋势的最小条件。Web 和 native 的摘要经过同一结果页计算，两者均可提供 `lives`、preaim 和 replay，Web timeline 的采样和 native run inputs 的精度不同，第一版选定 Web 工坊为基准并将来源写入记录。`score` 不能跨 scoring 规则比较；tracking 的 `score` 与击杀 scoring 的 `score` 单位不同。准确率必须显示分母；零枪、缺失 `lives` 或跳过的 preaim 相遇都应标为不足样本。

## 5. 不能用于诊断的字段或用法

1. 排行榜名次、社区 play count 和单次最高分不能证明场景教学质量或玩家能力。
2. 没有分母的百分比、跨 scoring 规则的分数、不同场景版本的秒数不能连成趋势。
3. `firstMoving`、movement HUD 的 `movingShots` 和 `shootingErrors.movement` 不能单独证明没有急停；它们缺少角色速度和输入状态。
4. replay 的可见敌人采样、位置和 shot tick 不是逐帧回放，不能支持精确的过冲、站位、信息处理或实战决策诊断。
5. `reactionTicks` 只在空场模式有清楚的出生/击杀语义；复杂对枪场景没有完整的信息获得和决策事件。
6. 低样本、场景修改、设置变化、暂停计时、辅助功能和 unranked 回合只能标为不可用于基线或需要人工复核。

## 6. T-001 结论

五项能力都有部分结果或单轮过程证据，但历史层只保留摘要。准确率、击杀/用时、tracking coverage 和限定场景的 preaim encounter 已有生产路径；逐枪、lives、完整 preaim、replay 和设置快照尚未进入可查询的教练历史。T-002 的模型必须显式保存来源、版本、条件、样本充分性和缺失原因，不能假设所有候选指标已经可持久化。

## 7. T-001 评审记录（2026-12-21）

**结论：通过。** 静态证据足以区分已有指标、可推导数据和采集缺口。验证命令退出 0（3,901 行匹配），逐项追踪见上文。

```powershell
rg -n "result|shootingErrors|killLog|preaim|replay|accuracy|al-workshop-runs-v1" app native
```

| 验收标准 | 结果 | 证据 |
| --- | --- | --- |
| 两端字段、类型、单位、生产和消费 | PASS | §1，核对 native 比率到页面百分比、命中与击杀口径 |
| 五项能力逐项分类 | PASS | §2，区分现算、回放估计、需补采集 |
| 保留、读取、删除和版本 | PASS | §3-4，核对摘要、位置时间线、输入录像、独立 SQLite 和备份 |
| 诊断禁区 | PASS | §5，列出急停、反应时、缺分母等限制 |
| 需求和任务同步 | PASS | PRD §2、§6.2、§16 与任务表引用同一审计基线 |

质量检查：沿用源字段名，标注压缩函数和代码位置；分开记录实时事件与历史摘要；未变更执行逻辑或新增采集。已标明原有录像上传及软删除边界。

改进：P0 无；P1 保留分母、来源和缺失原因；P2 后续按场景核验标定。门禁通过，仅解锁 T-002，由 Executor 提交数据模型草案。

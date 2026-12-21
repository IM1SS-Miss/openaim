# T-002 教练数据模型与本地持久化边界

版本：1.0

对应 [模型与存储适配器](../app/personal-coach-model.cjs) 和 [验收用例](../scripts/test-personal-coach-model.cjs)。字段证据见 [T-001](personal-coach-data-audit.zh-CN.md)。

本模型只使用 T-001 已确认的数据。它把“能显示的历史记录”和“能用于趋势比较的测量记录”分开保存。模型版本为 `schemaVersion: 1`，不会把旧摘要中缺失的字段补算成事实。

## 1. 记录层级和关联

```text
assessment（一次初测/复测协议）
  └─ round（其中一个场景回合）
       ├─ metric（由 round 的原始计数和条件计算）
       └─ completion（如果它属于训练计划）

scene ───────────────┘
diagnosis ── plan ── completion
assessment.baselineId → 另一条已完成的 assessment
```

- `assessment` 是一次有协议版本的初测或复测。它记录开始时间、状态和基线关联。
- `round` 是一个具体场景的一次运行。新回合必须指向 `scene`；计分轮必须指向 `assessment`。
- `scene` 是版本化的训练场景元数据。`shareCode` 相同不代表版本相同，趋势比较还必须匹配 `sceneHash` 和版本。
- `metric` 不作为独立的可写事实表保存；它由 round 的原始计数、来源和条件重新计算。这样不会保存一个无法追溯的百分比。
- `diagnosis` 引用一个或多个 round，并保存规则版本、观察事实、解释、置信度和验证方法。
- `plan` 引用诊断和经审核的场景；`completion` 记录计划中的一次实际执行，可以是完成、跳过或中断。

## 2. 核心字段

| 实体 | 字段 | 类型/单位 | 来源 | 版本和缺失处理 |
| --- | --- | --- | --- | --- |
| 所有实体 | `id` | 字符串，唯一 | 本地生成；旧记录导入为 `legacy:<原 id>` | schema v1 必填；重复 ID 拒绝导入 |
| assessment | `protocolVersion` | 正整数 | 教练协议 | 不同版本不能自动连接趋势 |
| assessment | `state` | `active` / `paused` / `completed` / `aborted` | 流程状态 | 只有 `completed` 可作为基线 |
| assessment | `baselineId` | 字符串或 null | 复测关联 | 只能指向更早的已完成 assessment |
| scene | `shareCode` | 字符串 | 工坊场景 | 必填；用于找到内容，不代替版本 |
| scene | `sceneHash` | 字符串 | 场景版本 | 必填；内容版本变化时新建场景记录，即使上游 hash 未变也要递增版本 |
| scene | `version` | 正整数 | 场景目录 | 必填 |
| scene | `ability` | 枚举 | 教练场景目录 | 仅允许五项能力枚举 |
| scene | `reviewed` | 布尔 | 人工审核 | 未审核场景不能进入 plan |
| round | `source` | `web` / `native` / `legacy` | 结果事件或导入器 | legacy 只用于展示，不进入趋势 |
| round | `createdAt` | Unix 毫秒或 null | 结果事件 | 旧记录缺失时保留 null |
| round | `phase` | `scored` / `practice` / `warmup` / `history` | 流程 | 只有 `scored` 可进基准趋势 |
| round | `end` | `cleared` / `time` / `died` 或 null | 结果事件 | 中断回合保持 null |
| round | `eligible` | 布尔或 null | `aim-local-result` 资格检查 | 不保存为唯一判断依据；模型重新检查条件 |
| round | `hits`, `shots` | 非负整数或 null | Web/native 结果 | 任一缺失时新回合 metric 是 `missing_counts`；不能从 accuracy 反推 |
| round | `reportedAccuracy` | 百分比或 null | 旧摘要展示值 | 只保留用于展示和迁移审计，不用于趋势计算 |
| round.snapshot | `engine` | `web` / `native` | 执行环境 | Web/native 不静默合并 |
| round.snapshot | `build`, `rulesVersion` | 字符串 | 应用和场景规则 | 版本不匹配时不可比较 |
| round.snapshot | `weapon`, `targetProfile` | 字符串 | 场景和装备 | 必须匹配 |
| round.snapshot | `durationSec` | 正数，秒 | 场景规则 | 必须匹配 |
| round.snapshot | `sensitivity` | 正数 | 玩家设置 | 变化会断开趋势 |
| round.snapshot | `resolution`, `crosshair`, `settingsVersion` | 字符串 | 玩家设置 | 缺失或变化会断开趋势 |
| round.snapshot | `stable` | 布尔 | 条件检查 | false 时不能进入趋势 |
| diagnosis | `ruleVersion` | 字符串 | 教练规则 | 规则升级需要新版本 |
| diagnosis | `confidence` | `low` / `medium` / `high` | 规则计算 | 单轮只能低置信度；跨轮样本门槛由规则另行校准 |
| plan | `version` | 正整数 | 教练计划 | 计划调整产生新版本 |
| plan | `budgetMin` | 正整数，分钟 | 玩家约束 | 必须为正数 |
| completion | `state` | `completed` / `skipped` / `interrupted` | 执行记录 | 未完成回合不能伪造完成 |

以上和下表均为 schema v1，未注明可空的字段必填，标识符、版本标签与枚举无单位。所有字段必须显式提供；允许空值时写 JSON `null`，不以空字符串、遗漏键或 0 代替未知。根对象的 `schemaVersion` 为整数 1，`scenes`、`assessments`、`rounds`、`diagnoses`、`plans`、`completions` 均为本地集合数组，初始值 `[]`。同一集合内 ID 不得重复。场景、协议和计划变更时保留历史引用指向的旧版本。

| 实体 | 字段 | 类型和单位 | 来源、约束及缺失处理 |
| --- | --- | --- | --- |
| assessment | `startedAt` | 非负整数，Unix 毫秒 | 开始时由流程记录；初测 `baselineId=null`，复测直接指向早于本次的已完成初测，不串联复测 |
| scene | `mapId`, `difficulty` | 非空字符串 | 来自审核目录的地图和难度标识；未知则不建基准场景。能力为 `placement/tracking/duel/preaim/movement` |
| round | `shareCode`, `sceneId` | 字符串、可空引用 | 分享码来自场景或旧摘要；新记录指向同码的场景版本，旧记录场景引用为空 |
| round | `assessmentId`, `snapshot` | 可空引用、可空对象 | 计分轮须关联评估；条件无法完整确认时整个快照为空。稳定性与设置版本由流程核实，无法核实不能默认稳定 |
| metric | `key`, `version`, `unit` | 常量 `accuracy`、整数 1、`%` | v1 仅计算命中率；变更公式时升级指标和存储版本，旧记录不得静默重算为新口径 |
| metric | `hits`, `shots`, `value`, `status` | 两个可空枪数、可空百分比、枚举 | 取自本轮，先判旧摘要，再判计数缺失、零枪、有效观测。任一新计数未知为 `missing_counts`，值为空；负数、非整数或命中多于枪数拒收 |
| diagnosis | `roundIds`, `metric` | 非空去重引用数组、`accuracy` | 仅引用可比较的有效计分轮，缺证据不建立诊断 |
| diagnosis | `observation`, `explanation`, `verify` | 非空文本 | 规则输出的事实、解释和验证方法，均须可溯至引用回合 |
| plan | `diagnosisId`, `sceneId`, `goal`, `rounds` | 两个引用、文本、正整数（轮） | 引用诊断与审核场景；目标和轮数来自当前计划版本。缺一不生成 |
| completion | `planId`, `roundId`, `at` | 计划引用、可空回合引用、Unix 毫秒 | 引用具体版本的计划；完成必须关联已结束的同场景练习轮，跳过无回合，中断可关联未结束轮。每轮只计一次，不超过计划轮数 |

应用在生成评估时负责检查协议要求的所有项目是否已经覆盖。模型拒绝空计分集或仍有未结束计分轮的完成状态。完成回合仅表示流程已结束，不能推出成绩达标。

## 3. 指标状态和 A/B/C

命中率的模型值始终由 `hits / shots * 100` 计算，显示百分比不是原始事实。状态和资格如下：

| 记录 | 保存后的关键字段 | `accuracy` 状态 | 趋势资格 |
| --- | --- | --- | --- |
| A | `hits=0`, `shots=10`, `source=web`, `phase=scored`, 条件完整且稳定 | `observed`, `value=0` | 可以 |
| B | `hits=0`, `shots=0`，其他条件相同 | `insufficient_sample`, `value=null` | 不可以 |
| C | `source=legacy`，`reportedAccuracy=0`，`hits=null`, `shots=null`, `snapshot=null` | `missing_legacy`, `value=null` | 不可以 |

原页面可能把三者都显示为 0%。教练仅将 A 显示为实测 0%；B 显示“无有效样本”，C 标明“旧摘要，条件缺失”。B 是没有开枪的无效样本，C 是缺少分母和条件的旧摘要。模型禁止把 B 或 C 的 `reportedAccuracy` 复制成可趋势的 `value`。

## 4. 趋势准入和比较

一次 round 只有同时满足以下条件，才进入个人趋势：

1. `phase=scored`，`source=web`，`end` 已知，`eligible=true`。
2. 所属 assessment 为 `completed`，场景 `reviewed=true`。
3. `snapshot.stable=true`，并且 `engine`、build、规则、武器、目标、时长、灵敏度、分辨率、准星和设置版本与比较对象一致。
4. 指标状态为 `observed`，分子和分母都存在，且分母大于零。
5. scene 的 `shareCode`、`sceneHash`、版本、地图和能力一致。

`trendKey` 对不合格轮返回 null；`comparable` 仅接受两个非空且相同的键。单条实测只能作为一个数据点，无法独立证明进步。比较键由以下内容组成，不包含玩家可修改的显示名称：

```text
baseline assessment
protocolVersion
scene id + shareCode + sceneHash + scene version + mapId + ability + difficulty + reviewed
engine + build + rulesVersion
weapon + targetProfile + durationSec
sensitivity + resolution + crosshair + settingsVersion
metric key + metric version
```

任何键不同都断开趋势，并解释为“条件变化”，不自动归因于能力提升或下降。模型不读取 `firstMoving`、`movingShots` 或 `shootingErrors.movement` 来生成急停诊断。

## 5. 旧数据、本地保存、导出、删除和恢复

- 旧 `al-workshop-runs-v1` 摘要导入为 `source=legacy`，生成 `legacy:<id>`，保留 `shareCode`、创建时间和 `reportedAccuracy`；缺少的 hits、shots、条件、场景 hash 和回合状态保持 null。
- 导入器拒绝已经带 `deletedAt` 的旧记录，不复活软删除数据；也不会从百分比推测 hits 或 shots。
- v1 数据以单个命名空间 `personal-coach-v1` 保存。使用调用方提供的 localStorage 兼容接口，`save` 校验后一次写入，`read` 在键不存在时返回空集合。未设置自动过期或静默裁剪；保留到用户清除或显式覆盖恢复。配额不足时上抛写入失败，不假报已保存。读取损坏数据或未知版本时报错，不自动覆盖。
- 导出是 schema v1 的 JSON，包含评估、场景、回合、指标所需原始计数、诊断、计划和完成记录。导出不包含 native run 文件、账号信息或未纳入模型的输入录像。
- 删除模型数据只删除 `personal-coach-v1`；应用现有的 `al-workshop-runs-v1`、整份 Chromium 备份和 native run 目录是独立边界，`clear` 不联动删除这些内容。整份 Chromium 备份可能含该键，恢复旧备份可重新带回已清除的教练记录；独立导出副本需另行删除。
- 备份恢复先验证 schema、ID 唯一性、引用完整性和条件结构，再通过一次 `setItem` 覆盖模型命名空间，不合并历史或自动导入旧摘要。恢复失败保留原数据。
- 旧记录和新记录都可以展示，但只有满足趋势准入的完整新记录才能比较。

## 6. 验证范围

`scripts/test-personal-coach-model.cjs` 覆盖：

- A/B/C 保存、读回和指标状态；
- 条件、协议、场景版本或来源变化时断开比较；
- legacy 导入不补造 hits、shots、replay 或急停结论；
- 导出、清除、恢复和无关 localStorage 键保持隔离；
- 无效备份在替换前失败。

本文件和验证脚本只定义 T-002 的模型边界，不接入训练界面、云端服务或新的采集字段。

## 7. T-002 评审记录（2026-12-21）

**结论：通过。** 模型与本地存储适配器可独立验证，训练界面尚未接入。验证命令在项目根目录执行：`node --test scripts/test-personal-coach-model.cjs` 通过 6/6；`npm --prefix app test` 通过 83/83（含专项），均无跳过。

| 验收标准 | 结果 | 证据 |
| --- | --- | --- |
| 版本及回合追溯 | PASS | §1-2；验证评估与复测、诊断证据、计划和执行回合的引用，拒绝重复完成与伪完成 |
| 字段语义及缺失 | PASS | §2-4；A/B/C 读回仍可区分，规则、设置、场景版本或引擎不同即不能合并 |
| 旧数据和存储生命周期 | PASS | §5；验证旧摘要、导出、隔离清除、显式恢复、写入失败和无效备份 |
| 已确认的采集边界 | PASS | 只使用命中与枪数计算命中率；导入旧摘要不猜测命中数，不把视角运动用作急停依据 |

质量检查：原始计数和派生指标分别命名，字段表列明单位和来源；按实体校验引用，存储接口独立于计算；严格校验导入字段，测试使用隔离的存储替身。未访问实际玩家数据。

改进优先级：P0 无阻塞；P1 在接入评估流程时核对实际快照来源与协议完整性；P2 根据场景审查结果扩展命中率之外的指标。门禁通过，下一项为 T-003 场景目录与质量标注。

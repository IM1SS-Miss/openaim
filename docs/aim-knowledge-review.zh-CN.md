# 枪法与身位教材核验表 · v3

2026 年 12 月 23 日，Codex 对照 10 份原始资料核对 50 张卡的机制背景、练习条件和排除项。训练动作、门槛与组数属于项目设计。没有外部教练签名，也没有开展真人效果研究。请勿将检索命中数当作教学准确率。

## 核验结果

- 首次点击时间包含移入画布和瞄准过程，不能直接测量反应时间。过甩、短甩及分方向等距训练需要已知起点，已撤下不匹配的快捷练习。
- 跟枪研究用于核对任务种类。帧覆盖率是本项目定义，刷新率变化可能影响结果。
- 移动、后坐和地图改动只按对应历史版本使用。身位与队友配合的问题仅给人工复盘建议。建议动作的效果还需本人对照验证。
- 命中反馈以开枪时刻为准，原生旧格式没有单枪命中时保留缺失值。

## 资料索引

| 编号 | 原始资料 | 核对位置 | 依据范围 |
|---|---|---|---|
| guide | [VALORANT Beginner’s Guide](https://playvalorant.com/en-us/news/announcements/beginners-guide/) | MAPS / TIPS | 停稳射击、关注转角和遮断视线 |
| net | [Peeking into VALORANT’s Netcode](https://www.riotgames.com/en/news/peeking-valorants-netcode) | Game Fairness · The Networking Behind Peekers Advantage | 架点者看到对手后的反应窗口与网络条件 |
| angles | [VALORANT Patch Notes 4.04 · Icebox](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-4-04/) | Icebox · B Site Rework / A Site | 多条视线、清角和可控交火的设计案例，仅作历史示例 |
| fire | [VALORANT Patch Notes 0.50 · Weapon Updates](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-0-50/) | Weapon Updates · All Rifles / Tap Efficiency | 步枪再次射击时的精度恢复机制，仅作历史说明 |
| aim | [Assessment of human expertise and movement kinematics in first-person shooter games](https://www.frontiersin.org/journals/human-neuroscience/articles/10.3389/fnhum.2022.979293/full) | Flicking Skill Assessment · shot time and shot error | 落点误差、瞄准运动、速度与精度的权衡 |
| tracking | [Impact of focus of attention on aiming performance in the first-person shooter videogame Aim Lab](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0288937) | Methods · Circleshot | 移动目标跟随任务，本文练习采用自定义覆盖率 |
| movement | [VALORANT Patch Notes 3.0](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-3-0/) | Weapon Updates · Weapon Deadzones / walk accuracy | 移动与射击误差，历史机制示例。按键顺序是本项目练习规则。 |
| split | [VALORANT Patch Notes 6.0 · Split](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-6-0/) | Split · A Main Box / A Rafters / B Rope Pocket | 箱体、上下层和近角对清角的影响，仅作历史示例。 |
| hit | [The State of Hit Registration](https://playvalorant.com/en-us/news/dev/the-state-of-hit-registration/) | Case Study 1 / Case Study 2 | 开枪与命中特效的时序和视觉误读。 |
| combine | [VCT Challengers NA and Aim Lab announce The Aim Lab Combine](https://playvalorant.com/en-us/news/esports/vct-challengers-na-and-aim-lab-announce-the-aim-lab-combine/) | Headshots / Microflexing / Wallpeek | 官方列出的训练任务含头线切换、小幅修正和掩体探身。练法由本项目另行设计。 |

## 逐卡清单

数字指纹前 12 位用于定位本次核验的卡片与来源版本。[完整指纹清单](../app/aim-lab/review-manifest.json) 与 [教材](../app/aim-lab/knowledge.json) 一起提交。检索会校验卡片、来源与版本，资料撤回、内容变更或未列入清单时不返回该卡。指纹只作变更检测，不能替代外部身份签名。资料下架时停用对应来源，修改后重新对照资料、检查例外、更新对应清单并回归。

| 卡号 | 动作 | 来源 | 核对后的适用边界 | 指纹 | 教练签审 |
|---|---|---|---|---|---|
| place | 定位与首发 | aim | 二维圆靶首击不等同实战首发爆头率。 | 096b3fbb17df | 待审 |
| over | 过甩后的回拉 | aim | 必须知道每次移动的起点和方向，偏右不等于过甩。 | e78c9b69b81a | 待审 |
| under | 短甩与二次修正 | aim | 起点未知或途中变向时不判短甩。 | c49ce279e9eb | 待审 |
| micro | 小目标微调 | combine | 小靶成绩不用于诊断手部问题。 | 2f70af9303cc | 待审 |
| swap | 定点切换 | aim | 切换指标排除第一靶，整轮分数含第一靶。 | ddd66049f058 | 待审 |
| tempo | 速度与精度 | aim | 比较时保留命中和耗时两项。 | de28d26b1e49 | 待审 |
| track | 横移跟枪 | tracking | 跟随任务采用项目自定义的帧覆盖率，不能推断实战命中率。 | 11bf8b659ec9 | 待审 |
| reverse | 变向后重新跟上 | tracking | 自动统计只覆盖全程，分段观察需回放。 | 6c4eb63600d9 | 待审 |
| head | 预瞄高度 | combine | 同高度站姿才有共同参照，蹲姿和斜坡单列。 | 37fc610c90ec | 待审 |
| stop | 停步单点 | guide | 松键仅代表输入，不能推算当前武器恢复时间。 | c2396c32766b | 待审 |
| burst | 点射间隔 | fire | 历史机制只支持做对照，间隔需在当前游戏实测。 | 05b4282e1166 | 待审 |
| cover | 掩体与退路 | combine | 遮挡视线不保证挡住伤害。 | 9a6a36d9fdfb | 待审 |
| slice | 逐角清理 | angles | 无法拆分的角度排除，不能用输赢倒推清角质量。 | 81e97287b6b3 | 待审 |
| cross | 同时暴露多条视线 | angles | 未知敌人位置只能标记潜在视线。 | 1b9e552e147e | 待审 |
| hold | 架枪留量 | net | 架枪距离随入口、移动方式和网络变化，没有统一像素值。 | 04a843d35d48 | 待审 |
| wide | 拉出幅度 | angles | 被迫出掩体或主动配合的回合单列。 | 21fe1be47c46 | 待审 |
| repeat | 重复探头 | net | 仅作情境自评，不能从一次重复露头推断固定习惯。 | b0151f9bfff2 | 待审 |
| peek | 探身与架点时机 | net | 本人视角看不到对手的实际反应窗口。 | b57ea842370f | 待审 |
| horizontal | 水平转向偏差 | aim | 需另设等距靶，内置固定点序并非等距。 | 821fae346fc6 | 待审 |
| vertical | 上下转向 | aim | 固定中心起点，排除横向移动。 | e26375239f76 | 待审 |
| diagonal | 斜向定位 | aim | 需按起点和目标方向分组，不能用落点方向替代移动方向。 | f6912d6e53d1 | 待审 |
| distance | 大跨度切换 | aim | 只在相同靶面比较，先手工划分间距。 | d476c3f2278e | 待审 |
| precisionSize | 小靶与大靶对照 | aim | 简易和标准不能合并计算变化。 | 9872f6fd6011 | 待审 |
| time | 点击耗时的含义 | aim | 总耗时含鼠标移入及动作时间。 | 4ab8c7b261bc | 待审 |
| bias | 散点和偏向 | aim | 统计相对靶心的方向，不推断手腕姿势。 | 9ed23f43274b | 待审 |
| consistency | 重复测量 | aim | 三轮为试行观察窗口，不能代表长期水平。 | bd310ecc7cbe | 待审 |
| speedcost | 提速后漏点 | aim | 同时发生的变化无法证明因果。 | d6e07915e16e | 待审 |
| slowcost | 命中增加但变慢 | aim | 延长瞄准时间可能提高命中，需保留两项。 | 8089be562b8f | 待审 |
| lead | 提前量与跟随 | tracking | 跟枪帧覆盖不能反映前后方向，需录像。 | b942f4233265 | 待审 |
| reacquire | 脱靶后重新贴合 | tracking | 失去画面的片段不计。 | 0d3ff4a3fde7 | 待审 |
| coverage | 跟随覆盖率 | tracking | 相邻帧有关联，不作独立试验。 | 6ce17f131435 | 待审 |
| trackSpeed | 跟随速度变化 | tracking | 简易模式同时改变速度和尺寸，不能单独归因。 | 96364f7f4e76 | 待审 |
| release | 松键顺序 | movement | 移动误差与输入先后需分开验证。 | efa36b2d72a9 | 待审 |
| skipmove | 漏掉移动步骤 | movement | 本练习要求每靶有新输入，实战无需每枪移动。 | af4c452c191b | 待审 |
| walk | 慢走射击 | movement | 历史数值不作为当前慢走弹道。 | 95eb36c7facd | 待审 |
| counter | 换向与停步 | movement | 不主张反向键必然更快。 | ac8719963229 | 待审 |
| tracer | 曳光与开枪帧 | hit | 视觉效果可能晚于输入，不强制固定偏移帧数。 | 6c7554c488b5 | 待审 |
| hitreg | 命中反馈核对 | hit | 单段录像不足以证实服务器判定错误。 | 706f188162be | 待审 |
| crouch | 目标蹲下时的瞄准 | hit | 特效位置受姿态变化影响，不能反推击中部位。 | 21abc13b6cc1 | 待审 |
| reset | 换靶前收枪 | fire | 先固定武器和距离，不给通用恢复毫秒数。 | 1fd6636771fb | 待审 |
| upper | 上下双层视线 | split | 历史地形用于举例，当前地图需实测。 | c74e6a2d1295 | 待审 |
| pocket | 贴近凹角 | split | 具体近角随地图改动，先确认可见性。 | b7fecaf3d149 | 待审 |
| box | 箱体旁的视线 | split | 箱体可能被穿透，视线只表示可见范围。 | dd1b157bc498 | 待审 |
| entry | 过门时暴露 | angles | 不同入口分组，未核实的枪线按未知处理。 | fab1fcc6b68d | 待审 |
| anglechange | 更换架点 | angles | 不主张固定轮换频率。 | 4dd21d7383b2 | 待审 |
| support | 队友补枪视线 | guide | 同一视线不代表队友一定能完成补枪。 | 77e2b70a604c | 待审 |
| pause | 停在开口中央 | angles | 没有安全停点时不计失误。 | 433b6e781a1f | 待审 |
| jiggle | 探查与交火分开 | net | 不能用本方画面判断敌方是否看到。 | 0e24e3024882 | 待审 |
| latency | 高延迟架点 | net | 无法从单场表现证明延迟影响。 | 614e517b03fc | 待审 |
| exit | 接敌后撤回 | combine | 被迫交战和退路失效时单列。 | 97247284061d | 待审 |

## 专业复核记录

专业教练逐卡查看来源、适用条件、替代解释、错误示例、纠正动作和可测指标。复核时记录卡号、指纹、教练姓名或可核验代号、日期、适用版本、反例、结论与修订意见。涉及游戏版本时记录实际复核条件。只给有证据的具体版本签审。签审结果与是否进入正式训练计划分别评估。

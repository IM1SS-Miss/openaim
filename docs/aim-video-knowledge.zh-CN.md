# 视频案例核验表 · v4

2026 年 12 月 23 日，Codex 从 Riot 官方特工页面定位 12 段实机演示，按视频显示时间戳抽取代表画面，在动作变化处加密采样。整理为 14 张枪法和 10 张身位案例。未使用只有标题、章节或未经核对字幕的视频。项目不收录原片、截图、音轨或字幕。

## 如何阅读

时间按各自原片的起点计算，表中为抽样观察区间。区间端点不代表技能生效帧、真实输入时刻或反应时间。官方演示提供可观察的顺序，练习和验证指标由项目设计。示例只用于通用动作复盘，没有进行针对当前国服版本的技能参数校准，也没有真人教练签审。

点击时间可在浏览器回看片段。若播放器忽略媒体时间参数，请根据标注的秒数定位。每个原片的 SHA-256、时长和帧率存放在[资料台账](../app/aim-lab/knowledge.json)。检索时检查本地卡片及来源的版本指纹，不会联网探测原片变化。更换原片后需要重新取样并更新对应的卡片指纹。

## 原片清单

| 官方来源 | 时长（秒） | 帧率 | 原片指纹前 12 位 |
|---|---:|---:|---|
| [尚勃勒 · HEADHUNTER](https://playvalorant.com/en-us/agents/chamber/) | 7.633 | 30 | 1a304d45db48 |
| [尚勃勒 · RENDEZVOUS](https://playvalorant.com/en-us/agents/chamber/) | 14.500 | 60 | becee2ce4a10 |
| [尚勃勒 · TOUR DE FORCE](https://playvalorant.com/en-us/agents/chamber/) | 15.500 | 60 | cba033a41bcc |
| [壹决 · DOUBLE TAP](https://playvalorant.com/en-us/agents/iso/) | 14.500 | 60 | af1d2274af90 |
| [壹决 · CONTINGENCY](https://playvalorant.com/en-us/agents/iso/) | 12.683 | 60 | 7488d040345f |
| [不死鸟 · CURVEBALL](https://playvalorant.com/en-us/agents/phoenix/) | 11.700 | 30 | 0f11faaa7a61 |
| [芮娜 · DISMISS](https://playvalorant.com/en-us/agents/reyna/) | 21.966 | 30 | d8c35b8b1ac8 |
| [捷风 · TAILWIND](https://playvalorant.com/en-us/agents/jett/) | 9.383 | 60 | f2defd330505 |
| [霓虹 · OVERDRIVE](https://playvalorant.com/en-us/agents/neon/) | 6.500 | 30 | 9747b7bb20e6 |
| [幽影 · SHROUDED STEP](https://playvalorant.com/en-us/agents/omen/) | 10.333 | 30 | 450527629210 |
| [暮蝶 · Pick-Me-Up](https://playvalorant.com/en-us/agents/clove/) | 16.683 | 60 | da1dd60b8fbf |
| [芮娜 · LEER](https://playvalorant.com/en-us/agents/reyna/) | 12.900 | 30 | 6c913eca1a07 |

## 枪法

| 动作 | 原片区间（秒） | 画面观察 | 复核方式 | 边界 |
|---|---|---|---|---|
| 开镜前先找目标 · scopeEntry | [尚勃勒 · HEADHUNTER 2.033–2.833](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data_live/745571f61d83d880c42278a35a072cdd8b7bfa12.mp4#t=2.033,2.833) | 右墙移出后可见两人，镜框出现时远处一人在框内，另一人在框外右侧。 | 记录目标已在框内的次数和可判定次数。 | 不能据此规定远近优先级。 |
| 退镜后的第二个目标 · scopeSwap | [尚勃勒 · HEADHUNTER 2.833–4.433](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data_live/745571f61d83d880c42278a35a072cdd8b7bfa12.mp4#t=2.833,4.433) | 远处出现命中反馈后镜框退出，画面移向右侧，随后第二个目标倒下。 | 单列换靶首击和间隔。 | 二维靶无法模拟镜头缩放。 |
| 狙击首枪后复架入口 · scopeReturn | [尚勃勒 · TOUR DE FORCE 3–5.5](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data_live/49f14376a65d54586c350e7fe863ba30911032a0.mp4#t=3,5.5) | 开枪后镜框消失，随后再次开镜对着同一门洞。 | 统计同入口复架仍需大幅修正的次数。 | 只看复位，不评价继续架枪是否安全。 |
| 从旧落点移向第二人 · scopeShift | [尚勃勒 · TOUR DE FORCE 5.5–9.5](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data_live/49f14376a65d54586c350e7fe863ba30911032a0.mp4#t=5.5,9.5) | 目标先在镜内右侧，随后靠近中心，射击时镜框退出。 | 记录第二人首击结果和回拉次数。 | 无法从目标靠近中心推断鼠标移动量。 |
| 从人物切向上方小目标 · orbLift | [壹决 · DOUBLE TAP 2.4–3.3](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/11ad2731215ec978c89fdb675aaf3b591c3c3c55.mp4#t=2.4,3.3) | 人物上方出现紫球，镜头向上转并出现射击效果。 | 记录上方目标可见时的首击结果。 | 内置题面不单测垂直转向。 |
| 打球后回到头线 · orbDrop | [壹决 · DOUBLE TAP 3.3–4.5](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/11ad2731215ec978c89fdb675aaf3b591c3c3c55.mp4#t=3.3,4.5) | 向上射击后视角下移，左侧箱旁仍可看到另一人。 | 标记下移是否越过新目标及首击结果。 | 不据此认定应该优先打球。 |
| 屏障消失后确认目标 · screenExit | [壹决 · CONTINGENCY 8.5–11](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/5e331c774ffde4e8e0c45a8844b0237b7d75ba3b.mp4#t=8.5,11) | 第二视角中屏障逐渐占满画面，随后通道重新可见。 | 分别记录见人后开火与对遮挡开火次数。 | 压制和明确预穿意图单列。 |
| 门框预瞄与初见修正 · doorTrack | [不死鸟 · CURVEBALL 3–4.2](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/c62125b1b5637b7b0e0881348502f7e8b8e93572.mp4#t=3,4.2) | 画面从墙边过渡到拱门内，人物出现在通道中央附近。 | 分开记录高度和横向误差。 | 只比较同一入口相似站位。 |
| 武器离手时保留目标参照 · returnHands | [芮娜 · DISMISS 1.2–4.4](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/6a7db5a37dd8e6e6671699ff30ad297cf1f2eeda.mp4#t=1.2,4.4) | 视角从步枪切到双手特效再恢复步枪，左侧人物仍可见。 | 记录重新持枪后仍需大幅修正的次数。 | 技能时段不能算作纯瞄准反应时间。 |
| 从高台向下寻找目标 · dropTrack | [霓虹 · OVERDRIVE 1.5–2.7](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/917de7be4f9bad96b54f47a4de6f91c323a57a6a.mp4#t=1.5,2.7) | 视角接近平台边，镜头向下转，亮线指向较低处的人物。 | 记录首次纵向修正方向。 | 特殊攻击演示不支持普通步枪弹道结论。 |
| 跟随与跨区换靶分段 · trackBreak | [霓虹 · OVERDRIVE 3.5–5.5](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/917de7be4f9bad96b54f47a4de6f91c323a57a6a.mp4#t=3.5,5.5) | 亮线先朝下方右侧，画面随后转向更远的通道。 | 单列换靶空档和覆盖帧。 | 亮线不能证明逐帧命中，单靶练习不测切换。 |
| 从箱顶重新预瞄低门 · highDoor | [幽影 · SHROUDED STEP 8.4–9.6](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/33550fee410c5a55ea8832f41827a12aaddb686f.mp4#t=8.4,9.6) | 从箱顶向下转动视角，门洞和地面逐渐进入画面。 | 分站位记录初见时上抬和下压的次数。 | 不能从空门确定精确头线。 |
| 同一门洞的相邻双靶 · sameLane | [暮蝶 · Pick-Me-Up 0–1.6](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/4adb022f083d3887f73d23f60de71cccb45e6d83.mp4#t=0,1.6) | 门前两人同框，右侧人物出现射击反馈后另一人仍在门边。 | 统计相邻目标之间的第二靶首击。 | 演示不决定先左还是先右，内置点序包含不同间距。 |
| 处理空中干扰后回到入口 · eyeReset | [芮娜 · LEER 10.4–12.4](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/01030fba2df618b91c6185bb076f54e8c6c40415.mp4#t=10.4,12.4) | 上方出现紫色物体，视角上抬，遮蔽消退后重新看到远处入口。 | 记录返回后是否仍需大幅下调。 | 不判断击毁时刻或技能收益。 |

## 身位

| 动作 | 原片区间（秒） | 画面观察 | 复核方式 | 边界 |
|---|---|---|---|---|
| 同屏双人时检查第二条线 · splitTargets | [尚勃勒 · HEADHUNTER 2.3–3.1](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data_live/745571f61d83d880c42278a35a072cdd8b7bfa12.mp4#t=2.3,3.1) | 远通道和右侧近处各有一人，镜头随后集中到远处。 | 区分可拆分、不可拆分和未知。 | 同屏不能证明两人都能开火。 |
| 出掩体前预选回撤点 · escapeRoute | [尚勃勒 · RENDEZVOUS 5–8](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data_live/6d191f3734a8170d99f66642041da9f33240d319.mp4#t=5,8) | 地面可见标记，视角接近灰墙后逐渐打开到沙地通道。 | 记录出角前能指出退路的次数。 | 技能位移和步行退回分组。 |
| 回撤后重查侧面 · resetAngle | [尚勃勒 · RENDEZVOUS 8–10.5](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data_live/6d191f3734a8170d99f66642041da9f33240d319.mp4#t=8,10.5) | 通道视角经亮色特效切回平台，武器出现后画面向右转。 | 记录漏查的方向。 | 片中没有证明回撤点安全。 |
| 移动遮挡两侧的空隙 · movingGap | [壹决 · CONTINGENCY 2.5–6](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/5e331c774ffde4e8e0c45a8844b0237b7d75ba3b.mp4#t=2.5,6) | 屏障沿通道前移，两侧仍能看见箱体和部分地面。 | 记录侧面新增开口次数。 | 可见范围无法证明子弹碰撞范围。 |
| 道具切枪与出角顺序 · flashDraw | [不死鸟 · CURVEBALL 1.8–3.3](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/c62125b1b5637b7b0e0881348502f7e8b8e93572.mp4#t=1.8,3.3) | 亮球离手后步枪重新出现，门内人物随后进入视野。 | 记录初见时武器已出现的次数。 | 武器出现不等于可以开火，无法证明对方已被闪。 |
| 长位移后辨认通道终点 · dashStop | [捷风 · TAILWIND 2.4–3.6](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/ec6b3cf1f8ac09d597b0193de1d7bb81335b40e4.mp4#t=2.4,3.6) | 开阔区域的视角快速进入两墙之间，绿色箱体退到画面左侧。 | 检查终点是否接近预选遮挡。 | 原片没有对枪结果，不能证明终点安全。 |
| 侧移后重找门口 · dashEdge | [捷风 · TAILWIND 6–7.2](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/ec6b3cf1f8ac09d597b0193de1d7bb81335b40e4.mp4#t=6,7.2) | 视角快速横移后，绿箱相对位置改变，左侧出现近处门边。 | 统计终点新增但没检查的近入口。 | 技能位移距离不能照搬到普通横移。 |
| 上箱后检查脚下盲区 · highLand | [幽影 · SHROUDED STEP 6.4–8.8](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/33550fee410c5a55ea8832f41827a12aaddb686f.mp4#t=6.4,8.8) | 视角从地面转到箱顶，近处出现大块箱面，远侧入口相对位置改变。 | 每次标出一处新盲区或记为未知。 | 片中没有脚下敌人，不能推测具体藏人位。 |
| 横移时核对门边遮挡 · strafingView | [暮蝶 · Pick-Me-Up 2.4–5.2](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/4adb022f083d3887f73d23f60de71cccb45e6d83.mp4#t=2.4,5.2) | 门边有人物，右侧斜坡和墙体占画面比例随视角变化。 | 按方向记录新增的开口。 | 片中有技能状态，不能推断普通横移速度。 |
| 视野受限片段单独标记 · lostFrame | [芮娜 · LEER 6.4–9.6](https://cmsassets.rgpub.io/sanity/files/dsfx7636/game_data/01030fba2df618b91c6185bb076f54e8c6c40415.mp4#t=6.4,9.6) | 庭院画面出现紫色遮蔽，一度朝向地面，随后恢复视野。 | 受限片段单列，不计入可判定次数。 | 不能从特效推断其他玩家视野。 |

## 下一批的准入条件

选择能直接核验的公开来源或有权提供的素材。记录原片版本、观察区间、动作与反例。视角切换不能拼接为同一人的连续操作。将可见事实与原创建议分开，标出不能推断的事项。由复核者检查原片后再更新对应版本指纹，并给每个新动作增加检索问题。旧片撤回时将来源 active 设为 false。

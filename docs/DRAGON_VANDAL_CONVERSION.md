# Dragon Vandal 原生转换验证

当前已完成第一款逆向皮肤的端到端原生包转换，资源目录为 `CustomSkins/dragon-vandal`。

## 转换内容

- 使用 `Rifles__AK__Dragon` 的 1P GLB 枪体
- 映射到 openVaim 的 Vandal 13 骨运行骨架
- 使用默认 Vandal 的手臂、开火、换弹、检视和移动动作
- 从 DF、NM、MRS、AEM 生成 color、normal、orm 和 emissive 贴图
- 生成并校验 `dragon-vandal.pack`
- 在收藏界面注册为 `Dragon Vandal（原生转换验证）`

## 重新生成

```powershell
node tools/import-reverse-dragon-vandal.cjs
node scripts/build-reverse-skin-catalog.cjs
node scripts/check-skins.cjs
```

可以通过 `REVERSE_SKIN_ROOT` 指定另一份同结构的导出目录。

## 当前范围

这次验证使用默认 Vandal 动作，没有导入龙皮肤专属 VFX、击杀反馈音效和独立检视动画。导出的部分共享玩家骨骼节点会固定到武器根骨骼，以保证皮肤能在 openVaim 原生加载器中稳定读取。下一步可以在确认枪体位置和材质表现后，再补充专属动画和 VFX。

# Dragon Vandal 原生转换验证

当前已完成第一款逆向皮肤的端到端原生包转换，资源目录为 `CustomSkins/dragon-vandal`。

## 转换内容

- 使用 `Rifles__AK__Dragon` 的 1P GLB 枪体
- 映射到 openVaim 的 Vandal 13 骨运行骨架
- 使用默认 Vandal 的手臂、开火、换弹、检视和移动动作
- 增加 Dragon 火焰枪口 VFX，覆盖开火和检视状态
- 接入 Dragon 开火音效和 5 级击杀反馈音效
- 生成 Dragon 枪体专属检视动作，持续 3 秒并驱动枪体骨架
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

导出目录没有提供 Dragon 原始检视 PSA，因此当前检视动作是根据 Dragon 枪体骨架生成的原生 3 秒动作。它可以直接在 openVaim 中播放，后续拿到官方检视 PSA 时可以只替换 `gunInspect.anim`。导出的部分共享玩家骨骼节点会固定到武器根骨骼，以保证皮肤能在 openVaim 原生加载器中稳定读取。

## 原生编译环境

`array` 不需要手动复制。它位于 Visual Studio 的 MSVC 标准库目录。编译前必须加载 `vcvars64.bat`，让 `INCLUDE`、`LIB` 和 Windows SDK 环境变量生效。项目根目录新增的 `Build openVaim Native.bat` 会自动查找 Visual Studio、加载 x64 C++ 环境，然后构建引擎、导入器和测试。

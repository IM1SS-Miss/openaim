# openVaim Coach 1.6.2 · Windows x64 中文输入法修复版

此处记录早期输入法修复版。使用 DeepSeek 对话和统一工坊请参阅[当前桌面版](../INTEGRATION_GUIDE.md)。

[下载 Windows 安装包](https://media.githubusercontent.com/media/IM1SS-Miss/openaim/codex/windows-downloads/openVaim-Coach-Setup.exe) · [校验值和下载说明](https://github.com/IM1SS-Miss/openaim/tree/codex/windows-downloads)

安装包未签名，大小为 332,126,756 字节。首次启动会从上游项目 unkwsr/open-aim 的 1.6.2 资源清单下载缺少的文件，完整下载量约 4.8 GB，建议留出至少 20 GB 磁盘空间。请使用新目录，退出其他 openVaim 实例后再启动。程序沿用现有桌面版的本机训练档案。

## 输入行为

- 原生回合进程在创建训练窗口前对当前线程调用 ImmDisableIME，窗口创建、切回前台和更换输入语言时通过 ImmAssociateContext 断开该窗口的输入上下文。
- 移动按键继续按原始键盘扫描码读取，保留 WASD、左右 Shift 和原有自定义键位。大厅和其他应用的输入法设置保持不变。
- 拼音组合时，输入框中的回车、方向键和 Esc 交由输入法处理。组合结束后恢复大厅快捷键。

## 构建与验证

从已安装项目依赖的干净源码目录运行。先用根目录的 Build openVaim Engine.bat 编译 x64 Release 引擎，再运行下列命令。

```powershell
npm.cmd --prefix app test
npm.cmd --prefix app run test:coach-ui
npm.cmd --prefix app run build:coach
```

安装包位于 `app/dist-coach-ime/openVaim-Coach-Setup.exe`。本地构建默认不含大型资源包，安装版会按清单检查并下载。打包命令不会自动发布到 GitHub。

检查时确认原生进程的 aimval.log 出现 `Round thread IME disabled`，大厅可以进入隐世修所 C 长廊的开练画面。回归测试覆盖焦点切换、输入语言更改、物理键按下和释放以及大厅拼音组合事件。实际使用时，可在中文输入法开启的情况下按住 W 和 Shift，左右移动、切出窗口再切回，然后回到大厅输入中文，核对具体输入法的表现。

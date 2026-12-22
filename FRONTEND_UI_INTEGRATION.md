# openVaim Coach 桌面界面

桌面主进程通过 `app/main.js` 加载教练和工坊模块。请勿在 `personal-coach.js` 中重复注入资源标签。对话页使用独立模态窗口，API 配置和训练摘要均可从对话页打开。

- [使用说明与验证步骤](INTEGRATION_GUIDE.md)
- [DeepSeek 模型与安全设置](API_CHAT_INTEGRATION.md)

工坊详情的 **让 AI 分析此项目** 会预填问题。确认发送后，当前项目和已有记录才会交给所选模型。没有本机版本的官网作品会提示登录官网游玩或导入文件。
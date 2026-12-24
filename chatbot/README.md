# Quill

[打开聊天页](https://infinityhsiung.github.io/misc-tool-box/chatbot/)

## 私有代理

1. 在 Cloudflare Workers 创建一个 Worker，用 [worker.mjs](./worker.mjs) 替换默认代码。
2. 在 Worker 设置中添加两个 Secret。OPENAI_API_KEY 为自己的 OpenAI 项目密钥，CHAT_TOKEN 为密码管理器生成的独立随机口令（至少 32 个英文字母或数字）。不要把它们写进代码。建议限制项目的可用模型和消费额度。
3. 部署后将自己的 https://名称.子域.workers.dev 根地址和 CHAT_TOKEN 填入聊天页的「连接设置」。切勿在代理模式输入 API Key。口令持有者可消耗你的额度，泄露后立即轮换。
4. 选择账户可用的模型，点击 ping 后发送。访问口令仅在内存中，刷新后重填。仅在自己的可信设备使用。

## 数据及费用

- 仅供个人使用。临时直连模式会将 API Key 暴露给浏览器运行环境，建议使用私有代理。无第三方页面脚本。页面与同一 GitHub Pages 域名下的其他应用共享浏览器存储，敏感数据请另行保护。
- 记录保存在 localStorage，容量有限，无法保证永久保存。定期导出 JSON 到安全位置。导入会追加记录。多个标签页同时修改时，请导出冲突页面中的记录。
- 每次发送所选范围内已完成的问答及当前问题，不加系统提示或工具。默认全部历史，长对话可调整范围。store=false 不等同于服务商零留存。
- 费用按 [标准文本价格](https://developers.openai.com/api/docs/pricing) 估算，未单独计缓存写入差价、特殊费率及未返回用量的中断请求，以实际账单为准。点击单条用量展开原始 usage。

# 身体记录

从工具箱首页进入 `body_metrics_logger.html`。页面复用 `toolkit.css` 的颜色、卡片、字体和 480px 布局；专属样式及逻辑放在 `body-metrics.css` / `body-metrics.js`。根目录与 `dist/` 中的发布文件保持同步。

- 点指标直接聚焦数字输入。双侧默认先左后右，一次保存两条同时间戳记录；也可切换仅左或仅右。
- v2.0.2 移除内置臀围，增加髂围（`iliac_circumference`）和 abdomen1（`abdomen1`），均为无侧别的 cm 测量；不执行旧臀围记录迁移。
- v2.0.3 将 abdomen1 的显示名称改为“腹围1”，数据标识仍为 `abdomen1`，已有记录及 CSV 兼容。
- 测量条件、设备、备注在输入页展开填写；保存后的提示提供 10 秒撤销入口。
- 自定义指标保留在首页，导入的未知指标也会生成录入按钮。
- 每条记录支持 iOS 风格左滑操作。平时只显示紧凑内容，左滑后显示修改和删除；右滑或点空白处收起，一次只展开一条。桌面端可轻点记录，键盘可用 Enter / ← / → / Escape 操作。修改回填数值、测量时间、侧别、条件、设备和备注，保留记录 ID；未调整时间时保留原始时间戳精度。删除先确认，新增、修改和删除后均有 10 秒撤销入口。检测到其他页面已更改该记录时停止覆盖。
- 最近列表默认显示 20 条，可逐次展开更早记录进行管理；CSV 导出包含全部记录。CSV schema 保持 `timestamp,metric,value,unit,side,condition,device,note`。导入支持 BOM、CRLF、多行引号字段及列顺序调整，按八字段内容去重（时间归一化后比较），先完整校验再合并，错误文件不部分导入。
- 记录采用 ISO 8601 UTC 时间，界面显示本地时间；左右侧为 L / R，无侧别为空。
- 存储键为 `everyday_toolkit_body_metrics_v1`，包括 records 和 custom。仅当前浏览器和来源可见，不上传、不跨设备同步。原 ChatGPT 附件未提供，无法确认旧版 localStorage 键，旧版记录请通过 CSV 转入。
- 访问地址、浏览器或独立文件改变时，本地存储可能不同；先导出再迁移。iPhone 上建议通过已托管的网站在 Safari 使用。单文件可在支持执行本地 HTML 的浏览器中打开，文件预览器不等同于浏览器。

## 验证

```sh
node tests/body-metrics.test.cjs
node tests/nianhao.test.cjs
node tests/worlds.test.cjs
```

浏览器测试需要 Playwright 和 Chromium。启动静态预览服务后运行：

```sh
BODY_METRICS_URL=http://127.0.0.1:8765 node tests/body-metrics.browser.cjs
BODY_METRICS_URL=http://127.0.0.1:8765 node tests/body-metrics-edit.browser.cjs
```

如 Chromium 安装位置不同，可用 `CHROME_PATH` 指定可执行文件。浏览器测试使用隔离上下文，不会写入用户已有记录。已检查 320 / 375 / 390 / 430px 手机宽度、桌面宽度及 360px 可视高度模拟键盘空间。实际 iPhone Safari 的键盘和下载交互仍需真机确认。

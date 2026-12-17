# 永联物业设备全生命周期数智化平台 · Cloudflare Pages 版

前端使用 React 和 TypeScript，Pages 的 `_worker.js` 处理 `/api/` 接口，数据保存在 D1。部署时只发布构建生成的 `dist` 目录。

[公开看板](https://xunwei-ops-demo.pages.dev/) · [03 组手机巡检](https://xunwei-ops-demo.pages.dev/inspect/3)

## 问诊与健康评估

- [在线问诊](https://xunwei-ops-demo.pages.dev/#consult/1)　选定设备后可问“最近四周能耗有异常吗？”或“维修工单还有哪些未结？”。查看调用进度，点击答复中的编号核对设备记录。公网通过 UCloud AstraFlow 调用 DeepSeek，默认全站每日 50 次，每个 IP 每分钟 3 次，按北京时间重置。超限或服务不可用时仍可查看本地摘要及五步报告。
- [排污泵问诊](https://xunwei-ops-demo.pages.dev/#consult/1)　输入“排污泵异响”，依次选择“间歇刮擦或撞击”和“电流升高且波动，流量下降”。查看安全前置、排查步骤与分支建议后，点击「回写健康档案」。
- [健康档案](https://xunwei-ops-demo.pages.dev/#health/1)　选择运行中的设备，点击「健康评估」。可用四个示例试算，手工核实后再保存。预警创建 7 日内检修工单，高危生成两条站内模拟通知和一项评估任务。读数由人工录入，健康分由评分规则计算。
- [能耗优化](https://xunwei-ops-demo.pages.dev/#weekly/1)　支持逐台和批量设置冬夏及可选过渡季范围。高于上限需人工复核，低于下限仅提示异常。可在「节能知识库」引用案例或录入经验。

## 纯静态运行

在本目录运行 `npm ci` 和 `npm run build:static`。只将 `site/` 内的文件发布至静态主机。无需 Worker、数据库服务或环境变量。首次初始化读取合成的 `demo.json`，后续修改保存在同源浏览器的 IndexedDB 中，清除站点数据会删除本机修改。请通过 HTTP(S) 访问，二维码使用 `?inspect=组号`，不同浏览器不共享数据。运行 `node test-care.mjs` 可检查评分边界、复核、诊断和联动。

## 设备台账

在「设备台账」点击类型名称即可筛选。示例包括 24 台排污泵（01–03 组）、10 台变压器（04 组）、10 台消防泵（05 组，含 2 台已退役）、2 台电梯（06 组）和 2 台高压进线柜（07 组）。每组可独立扫码。演示型号、位置和用电数据仅供试用。

## 每周能耗

在[能耗优化](https://xunwei-ops-demo.pages.dev/#weekly)中选择设备。管理员点「设置基准」填写冬夏两季的起始月份、每周最低和最高用电量。操作员点「录入周能耗」，选择统计周内任意一天，录入整周合计（kWh）。可补录和修正，系统保留修改前后的记录。

- PWB-001 示例按周一归季。11 月至次年 4 月为冬季，170–230 kWh/周。5–10 月为夏季，220–280 kWh/周。示例取值可修改，不代表实际设备额定指标。
- 绿色区域含上下限。高于上限生成待复核预警，低于下限仅标记偏低。未录入周留空。蓝线是每周实测，虚线是前 4 个自然周中同季、同一版基准内正常值的中位数。没有合格样本时取设定范围中点。虚线作为参考，不改变预警边界。
- 首次设置也用于补录历史周。修改从本周起生效，已有本周读数自动复算。历史周保留其原有规则。修正读数后，图表按最新记录重算，历史快照保留当时的基线和操作员。
- 点击「仅看异常」筛选，再点「待复核」提交意见，可确认后关联维修，或忽略并关闭。可在「历史查询」按周一日期查询周能耗，在「数据导出」下载季节基准和周读数。周能耗和日功耗独立记录，不会重复累计用电量。

## 本机预览

安装 Node.js 22.12+，进入 `CloudflarePages`。首次使用时，将 `wrangler.example.jsonc` 复制为 `wrangler.jsonc`，保留示例中的全零 ID 即可在本机预览。此配置已加入 Git 忽略列表。

```sh
npm ci
npm run build
npm run seed:local
npm run preview
```

打开终端显示的地址。模拟数据库保存在仓库根目录的 `.d1` 中。只在首次建库时执行 `npm run seed:local`。示例包含 48 台设备、7 组、28 天日读数和 26 周用能记录。样例日期固定，可在「功耗分析」查看 2026-12-17 的记录，或在「能耗优化」向前翻页查看对应周。

## 部署到自己的 Cloudflare 账号

1. 使用已验证邮箱的账号运行 `npx wrangler login`，然后运行 `npx wrangler whoami` 确认目标账号。
2. 运行 `npx wrangler d1 create yonglian-device-ops-db`。将返回的数据库名称和 ID 填入本地 `wrangler.jsonc` 的 `database_name` 和 `database_id`，保留绑定名 `DB`。
3. 确认绑定的是新建空库后，运行一次 `npx wrangler d1 execute DB --remote --file=bootstrap.sql` 导入样例。更新网页时跳过这一步。
4. 运行 `npx wrangler pages project create` 创建项目，选择唯一的项目名和生产分支 `main`。把 `wrangler.jsonc` 中的 `name` 改成相同的项目名。
5. 运行 `npm run build` 和 `npm run publish:pages`。使用返回的 HTTPS 地址检查 `/api/health` 是否显示 `"ok":true`，再打开 `/inspect/3` 验证手机巡检页面。

## 配置在线问诊

运行 `npx wrangler pages secret put ASTRAFLOW_API_KEY --project-name <项目名>`，在交互提示中输入 AstraFlow 密钥，随后重新发布。使用 Pages 生产环境的加密变量。D1 调用计数表会自动创建，无需重新初始化数据库。模型按用量计费，服务端可设置 `AI_DAILY_LIMIT` 和 `AI_MINUTE_LIMIT` 调低上限。纯静态版不需要密钥。使用 Node.js 22.13 或以上版本运行 `node test-ai.mjs` 可离线验证额度和响应过滤。

## 说明

- 公共演示站允许所有访客查看、提交、修改和导出模拟记录，身份切换只用于演示。请勿录入真实姓名、敏感设备信息或密钥。
- D1 使用 records 表分块保存分类记录，revisions 表控制并发写入。各浏览器共享同一份演示数据。公开版不连接真实飞书群，避免访客触发外部消息。
- 此仓库未配置自动部署。将代码推送到 GitHub 不会更改现有的 Pages 站点。

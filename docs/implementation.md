# 连峰物业 · 巡检、告警、能耗、问诊与健康评估交付说明

[公开平台](https://xunwei-ops-demo.pages.dev/) · [问诊](https://xunwei-ops-demo.pages.dev/#consult/1) · [周能耗](https://xunwei-ops-demo.pages.dev/#weekly/1) · [健康档案](https://xunwei-ops-demo.pages.dev/#health/1) · [知识库](https://xunwei-ops-demo.pages.dev/#knowledge)

## 用电趋势和告警问诊

- 在[能耗优化](https://xunwei-ops-demo.pages.dev/#weekly/2)选择设备。周图显示所选自然周的周一至周日，季度图按周汇总，年度图按月汇总。点日期或左右箭头切换时段。点「周汇总」可查原有 12 周或 26 周的周报、基线和预警。
- 「录入日能耗」和「录入周能耗」限定所选周，日期不可晚于今天。补录历史时先切换周。日读数以最后一次修正为准。周报独立保存，不与日读数累加。
- 图表下方可切换「每周明细」「每日明细」「全部设备」。后者列出每台设备的周、季度和年度用电量，以及有记录的天数。可按设备或组名搜索，已退役设备只读。
- 在[告警中心](https://xunwei-ops-demo.pages.dev/#alerts)按「全部故障类型」筛选，例如「谐波超限」。在[巡检问诊助手](https://xunwei-ops-demo.pages.dev/#consult/1)选择同一台设备，「根据告警提问」会直接显示告警中心的设备名称与编号、告警时间、告警类型和异常详情。每组三条，按时间从新到旧排列。点「换一组」查看更多，记录不足三条时仅显示已有记录。
- 点击卡片与在告警列表或详情点「AI 问诊」会关联同一个告警编号，发送完全相同的问题，询问原因和处理方法。已处理的告警侧重复盘处置和复测结果。分组告警从告警中心发起问诊。单独打开问诊页不会自动发问。

### 统计与补录口径

- 统计日按中国标准时间。接口 `GET /api/state` 增加 `daily[设备编号 ID][YYYY-MM-DD]`，只取同台同日最后一次读数，数值 0 有效，缺报和未来日期不补零。周一至周日共 7 个日期，季度首尾跨周只取本季度日期，年度按自然月。季度和年度仅累计已有日读数，尚未结束的周、月是部分合计。
- 周图将每周上下限和动态基线按 1/7 折算为每日参考值。季度、年度按各统计段实际有日读数的日期累加参考值。曲线偏离用于提示，正式预警仍按独立周报上限和原同日功耗规则判断。日累计与上报周合计不一致时分开展示，日读数修正不会改写原周报。
- 从能耗优化提交 `POST /api/power` 或 `POST /api/weekly` 时携带 `week_start`（所选周的周一）。表单及服务同时校验统计日属于该周且不晚于今天。原有按日批量录入接口仍支持独立选择历史日期。
- 每台设备增加 3 个不同的故障案例，共 144 条，新增 20 种故障类型。沿用「巡检告警」大类，新字段 `alerts.fault_type` 记录具体故障，原案例按指标筛选。每次增加一条异常巡检、一条复测及触发与关闭的操作快照。已退役设备的问诊仅作历史复盘，分组告警保留组别及同组参考设备。
- 新增能耗使用标注「预置历史样本」的历史台账，部分统计日早于平台建档日。只填补默认设备的空缺，退役后不补用电。已存在的日读数、基准和手工周报优先。整周齐备才补历史周报，当前周展示日累计与已有周报。日用电导入按设备和周留批次记录，逐日明细见功耗导出。示例及阈值仅供参考。

## 设备巡检标准查询

扫码打开分组页，例如 [01 组排污泵](https://xunwei-ops-demo.pages.dev/inspect/1)。点「提交分组巡检」下方的「设备巡检标准查询」，默认选中本组设备类型。先看安全提醒和正常表现，再点开项目查看检查方法、适用的示例上限和异常处置。输入“启泵延时”可直接展开匹配项。切换设备类型只影响查询，返回后仍在原组，查询不会提交巡检记录。

排污泵、变压器、消防泵、电梯和高压进线柜各有 7 项，共 35 项。内容供巡检时参考，示例上限取自平台模拟巡检告警。现场以现行规范、设备说明书和项目规程为准。

查询内容随前端打包，位于 `CloudflarePages/src/inspection-standards.json` 和 `DeviceOps/frontend/src/inspection-standards.json`。按组的设备类型名称匹配 `type`，未配置的类型显示提示。每类有安全提醒 `safety` 和巡检项目 `items`，每项包含标题 `title`、正常表现 `normal`、检查方法 `method`、可选示例上限 `examples` 和异常处置 `action`。无需新增数据表。

## 单机巡检与告警

1. 打开[设备台账](https://xunwei-ops-demo.pages.dev/#devices)，在 PWB-001 行点击「详情 → 单机巡检」。从「专项排查」或「整改复测」点「关联告警」，可核对当次现象、读数、上次正常值、示例上限、原因、处置及复测结果。
2. 在「本机告警」查看这台设备的各类告警。要跨设备查询，可在[告警中心](https://xunwei-ops-demo.pages.dev/#alerts)选择「巡检告警」。在「历史查询」按设备和告警类型筛选，能看到触发和复测关闭时的记录。
3. 在[问诊](https://xunwei-ops-demo.pages.dev/#consult/1)选择 PWB-001，问“请查本机巡检和告警，上次泵体振动超限的读数、原因、处置和复测结果分别是什么？”可对照振动 5.7 mm/s、示例上限 4.5 mm/s、复测 2.4 mm/s。

48 台示例设备各有 11 次单机巡检和 4 条已处理的巡检告警，均标注「预置历史样本」。两台已退役设备只保留退役前的示例。示例上限仅供参考，不可用于现场判断。

### 补录范围与数据字段

首批按预置台账补充 240 条单机巡检、48 条已处理巡检告警和 336 条操作快照。首批记录按时间依次有例行巡检、专项排查、整改复测、跟踪巡检和近期例行巡检。排污泵、变压器、消防泵、电梯和高压进线柜使用不同的检查项，首批共涵盖 15 项指标。组巡检保留原范围，单机记录只绑定当次受检设备。

| 记录 | 字段与含义 |
| --- | --- |
| 单机巡检 `inspections` | `device_id`、`group_id` 定位设备和分组，`source` 标明来源，`phase` 为巡检环节，`metric`、`unit`、`value` 为指标、单位及读数，`note`、`result`、`time`、`operator` 记录现象、结果、时间和巡检人 |
| 巡检告警 `alerts` | `source`、`metric`、`unit` 与巡检一致，`inspection_id` 指向异常巡检，`value`、`baseline`、`threshold` 为异常值、前次正常值或示例正常值和示例上限，`time`、`operator` 标记触发时间和巡检人 |
| 告警复核 `alerts` | `cause`、`resolution` 为排查原因和处置说明，`recheck_id` 指向复测巡检，`verified_value` 是复测读数，`status`、`handler`、`handled_at` 记录状态、复核人和处理时间 |
| 操作快照 | 每次巡检、告警触发及复测关闭各留一条，历史查询支持按设备与「巡检告警」筛选，JSON 和 CSV 导出保留关联编号 |

补录仅用于展示历史，不修改既有手工记录、设备状态、健康评分快照或待办，也不补发飞书通知。日常人工巡检沿用原提交流程，示例上限不参与新巡检的自动判断。后续健康评估按原有规则将近 90 天内的巡检告警预填为一般告警，保存前可人工核对。

问诊优先检索单机记录，标明本机或同组范围。明确询问“本机”时可只查单机数据。已处理历史用于回顾，不能据此判定当前仍有故障。

## 在线问诊与数据来源

1. 在[问诊页](https://xunwei-ops-demo.pages.dev/#consult/1)选择设备，先问“最近四周的能耗有没有异常？”，再问“只查未闭环维修工单，列出工单号和期限”。两次查询的记录类型、条数和编号随问题和当前数据库内容变化。普通问答由模型按问题决定回答内容和篇幅，页面保留原有分段和引用。在线回答中的追问由模型决定，用户也可点击选项补充现象。五步诊断报告仍单独展示。
2. 发送问题后默认使用智能分析。AstraFlow 的 Qwen3.7 Flash 模型先通过 `query_device_records` 选择数据源、统计日期、条数和工单或告警处理范围。后端校验参数，在当前设备及相关分组内只读查询，再把真实记录交给模型分析。点击「快速重试」时，后端按问题直接选择要查的记录。如果模型未选择有效数据源，应用也会按问题查询，并如实标识。
3. 「调用过程」会显示查询来源、查到的条数、模型引用条数和耗时。点击回答中的数字，查看本轮实际引用的记录。编号由服务器校验并重新排列。多项提问只回答有记录支持的部分。如果模型仍列出缺项，系统会用同一批记录自动重答一次，可能增加一次模型调用费用。重答后仍有缺项说明时，页面直接展示记录摘要。安全警示会完整保留。查询结果为空时，助手会请用户确认设备、日期或现场现象。模型生成的文字不能充当数据库证据。引用只能证明原记录存在，判断仍需专业人员复核。界面将已标注的预置记录显示为「预置历史样本」或「系统预置」。数据库与 JSON、CSV 导出保留原始来源标记。
4. 输入“排污泵异响”。依次补充声音特征和伴随参数后，系统自动请求五步报告。也可在描述现象后直接点击「生成五步诊断报告」，或一次输入“排污泵启停瞬间哐当，运行时无持续异响，暂无电流和流量记录，请生成五步诊断报告”。输入“更正，……”补充新的现场信息时，系统重新查询并保留上一次结果以供对照。切换到另一件故障时点击「重新问诊」。
5. 模型生成判断、每个候选的置信度与特征、安全前置要求、排查内容、逐因处置和闭环动作。服务端校验字段、置信度范围、安全关键词及闭环要素，拦截建议泵类空载点动等危险表述，按分值降序排列候选并保留对应处置。证据不足时允许置信度为“待核实”。关键词检查不能保证建议正确，报告须经专业人员核实，严禁凭报告直接作业。
6. 点击「回写健康档案」才会保存模型、现场描述、报告全文和实际引用的记录快照。后续数据变化不会改写已归档结果。
7. Cloudflare Pages 服务端分段接收模型的报告正文，收齐后统一检查。模型答复被截断、未返回正文或连接中断时，会分别提示并显示查询摘要，避免把未完成的检修建议当成结论。报告缺项或安全校验失败时不展示、不归档残缺报告。未接通模型的版本只提供记录摘要。「快速重试」会重新读取设备库，替换本轮结果，不推进问诊步骤。「停止等待」仅停止本次页面等待，已经发出的请求可能计费。

### 数据、费用与配置

- 公网从 Cloudflare D1 查询，本地服务从 SQLite 查询，纯静态版只在本机 IndexedDB 查询并按规则作答。所有数据均为人工录入或预置历史样本，无传感器接入。同一统计周期采用最后一次录入值。日耗电按同类、同日对照，周耗电按当周的基准快照比较。
- 可查询周能耗、日耗电、维修、告警、巡检、耗损、健康评估和运行状态。查询详情选取匹配的近期记录，未结事项数按所有匹配记录统计。模型不能传入 SQL、选择其他设备、修改台账或关闭工单。
- 服务器向 [AstraFlow](https://astraflow.ucloud.cn/docs/modelverse/api_doc/text_api/openai_compatible) 发送问题与所选设备相关记录。普通问答附带最近三轮对话摘要。生成报告时使用本次现场描述，先前模型答复不作为现场证据。设备名称、具体位置、操作员、维修自由文本不在查询摘要内。用户主动输入的文本会发往平台，请仅用虚构数据。
- 默认模型为 `qwen3.7-flash`。应用不设置每日次数、每分钟次数、IP 配额、模型生成长度或专门的模型等待时限。默认问答通常调用两次，快速重试通常调用一次。查库选取、问答和五步报告均使用快速生成模式，关闭额外推理。公网访客可直接使用，部署方承担[按量计费](https://astraflow.ucloud.cn/docs/modelverse/price)的费用，账户余额、服务商限流和网络超时仍可能影响服务。
- Pages 在生产环境设置加密变量 `ASTRAFLOW_API_KEY` 后重新发布。本地可为 FastAPI 进程设置同名环境变量并重启。请勿将密钥写入网页、仓库、导出、日志或以 `VITE_` 开头的变量。停用在线模型时移除密钥并重启或重新发布。

### 接口和存储

| 项目 | 用途 |
| --- | --- |
| `GET /api/ai/status` | 仅返回模型和启用状态 |
| `POST /api/ai/consult` | 接收 device_id、可选 alert_id、question、history 和 mode。传入 observations 字符串数组表示请求五步诊断。按实际流程逐行发出 plan、query、records、model、done 事件。报告通过校验后，done 包含 answer、report 和 facts。未通过时返回 reason 和问题类别 issue |
| `care` 中的问诊归档 | source 标明数据库，evidence 存查询时间、范围、数量与依据，elapsed_ms 存耗时，engine、mode、fallback 标记引擎、问答模式及回退原因。JSON 和 CSV 包含已归档的快照 |
| 历史计数表 | 原有 ai_calls 表不再读写，新库无需创建 |

## 路演顺序

1. **先讲排污泵异响**。打开「AI 问诊」，选择 PWB-001，输入“排污泵异响”。系统识别给排水类与运行异响。依次选“间歇刮擦或撞击”和“电流升高且波动，流量下降”。记录首位候选、置信度和伴随特征。再输入“更正，只有启停瞬间哐当，电流流量暂无记录”，比较两份模型报告的排序及依据。对照安全前置、排查步骤、分支建议和闭环动作。点击「回写健康档案」，展开「问诊归档」核对结论。巡检逐台排查、告警详情也可直接进入问诊。
2. **展示基准与节能**。在能耗优化选一台在用设备，设置冬季 170–230、夏季 220–280 kWh/周。需要过渡季时点选月份并填范围。可用「批量基准」同时选择多台。按统计周周一所属季节，输入上限值应为正常，再输入上限加 1 生成待复核预警。点击明细中的「待复核」，填写意见并选已确认或已忽略。已确认可关联维修，已忽略关闭本次告警。将读数修正至低于下限，标记偏低，不新增预警。超限建议可引用至设备档案。点「知识库」搜索“地库公共照明”，查看红外、声控、分时示例。管理员新增同类型和同偏离方向的经验后会优先显示。
3. **验证四档联动**。从健康档案选运行中的设备，点「健康评估」。在评估页切换排污泵、消防泵和电梯，查看评分预览中的模板名称和五项权重。切换设备会重载该设备的数据，未保存的输入不会保留。核实数据并保存后才写入档案和触发联动。预警后设备处于维修中，从维修管理复核后可继续评分。高危时可查看责任人与主管的站内通知，登记专业评估结论。评估分数本身不会执行停机或报废。
4. **核对记录**。在「历史查询」选择运行状态、健康评估、问诊归档、引用建议、自有经验或告警，查看操作快照。在「数据导出」下载全部或单表 JSON、CSV。嵌套对象以 JSON 字符串写入 CSV。时间使用 UTC+8，统计日与操作时间分别保留。

![人工评估及分项预览](health.png)

## 运行与数据边界

- 公网版沿用 Pages、Worker 与 D1，访客共用可编辑数据。请只录模拟信息。选人用于留痕，未设置生产级鉴权。
- 纯静态版在 CloudflarePages 目录运行 `npm ci` 和 `npm run build:static`，部署 `site` 内容即可。可在该目录运行 `python -m http.server 8080 --directory site` 后访问 http://localhost:8080/ 。只能通过 HTTP(S) 加载。首次从合成数据初始化 IndexedDB，跨浏览器和跨设备互不共享，清除站点数据会重置。分组入口用 `?inspect=3`。不需要接口服务器和传感器。
- 本地版使用 FastAPI 与 SQLite，按原启动方式运行。老版本端口被占用时启动器依次尝试 8767、8769 等。数据库首次启动自动补表和新增字段，不清空既有数据。真实飞书仅留在原有本地告警通道，高危联动采用站内模拟。
- `service.ts` 是页面请求适配层。上线真实服务时沿用以下请求结构，并在服务端补充身份鉴权、重新计算分数、通知投递及审批系统校验。当前 Demo 由前端计算并提交可追溯的评分快照。知识库按本地规则匹配，行业示例不承诺节电比例。排污泵异响有专门的追问选项。五种设备的报告均由 AstraFlow 在线生成，置信度未按真实故障样本校准。严禁将问诊输出作为现场作业许可。
- 季节区间按周一月份确定，过渡季覆盖所选月份，冬夏起始月可配。基准调整从本周生效，本周读数自动复算，历史快照保留。趋势虚线仍取前四个自然周、同季、同版本正常读数的中位数，缺样取区间中点。虚线不改变上下限规则。旧版历史预警保留。

## 数据结构和接口

新增 `care` 逻辑表。SQLite 直接存表，D1 复用 records 集合与 revisions 版本校验，静态版使用 IndexedDB 中同构数组。每条写入同时产生 history 或 events 操作快照。

| 字段 | 含义 |
| --- | --- |
| id、event | 记录编号和事件类型，按新增顺序保留历史 |
| device_id、group_id | 设备及当时组号，全局经验可为空 |
| detail、payload | 便于检索的简述与结构化详情，SQLite 用 JSON 文本存储 |
| operator、time | 操作员和带 +08:00 的时间 |

| 事件或对象 | 关键字段和含义 |
| --- | --- |
| 运行状态 | state、previous、reason、approval、approved 记录状态、前值、依据和审批信息。管理员登记报废或恢复的审批结果。历史默认先查退役，再查未完维修、故障标志，最后取最新人工状态，无历史的在用示例设备默认运行 |
| 健康评估 | inputs 与 values 按相同下标保存输入说明和值。template、weights、dimensions、base、deductions、total、red、score、grade、action、memo、version 记录模板、分项、加权、扣分、红线、结论、备注和版本 |
| 健康联动、站内通知、大修报废评估、评估结论 | assessment_id 指向评分，repair_id、due 关联工单及期限，recipient、channel 记录通知对象及渠道，task_id、conclusion 对应专业结论 |
| 问诊归档 | dialogue、questions、symptom、category、report、engine、alert_id 保存对话、追问、分类、五段结论、引擎版本与告警来源 |
| 自有经验、引用建议、cases | type、direction、feature、advice、source 为设备类型、偏离方向、异常特征、建议与来源。引用保留案例 ID、作者、周一日期及读数 ID。cases 为只读行业案例集合 |
| week_rules | 新增 transition_months、transition_min、transition_max。冬夏和过渡季均按 kWh/周记录。批量设置仍逐台生成版本 |
| alerts | review_status 为待复核、已确认、已忽略或已解除，reviewer、reviewed_at、review_note 保存复核人、时间、意见。与原处理状态 status 分开，确认后仍可派修 |
| repairs | due 为健康预警工单截止日，初始状态为待检修，沿用维修复核流程 |
| devices 导出字段 | operating_state、state_time、state_operator、week_rule、health_score、health_grade、assessed_at 为当前状态、变更信息、周基准和最近有效评分。非运行时当前评分留空，历史仍可追溯 |

所有写请求带 operator 和 role。原接口路径保留。

| 接口 | 请求或返回 |
| --- | --- |
| POST /api/week_rules | device_id、可选 device_ids、冬夏范围与起始月、可选过渡月份及范围。批量提交为一次事务 |
| POST /api/weekly | device_id、day、value，超上限生成预警 |
| POST /api/week_review | id、value、rule_id、decision、note，校验读数和基准版本，避免重复复核 |
| POST /api/care | event、device_id、detail、payload，写入对应档案及联动 |
| GET /api/state、/api/history | 返回 care、原始业务数据、最近操作或筛选快照。静态版由浏览器适配层实现同构请求 |
| GET /api/export | table 支持 all、care、cases 和原有表，fmt 支持 json、csv |

## 自有经验

五类设备共补充 10 条示例，分别对应周能耗偏高和偏低。数据写入 care，按「自有经验」查询历史或随档案导出，页面以「预置历史样本」标明来源。管理员后续填写的记录照常独立保存。行业案例继续单独导出。

本地数据库升级到版本 6 时读取 `DeviceOps/frontend/src/experiences.json`。纯静态版更新时按设备类型、异常方向和异常特征去重，保留已有记录。新建 Cloudflare 数据库使用随附的预置数据。已有公网库通过「新增经验」追加，无需重建。

## 评分公式与参数

以所提供工作簿的「设备打分表」第 7–41 行和「标准与说明」第 23–49 行为依据。D1 使用表中实际公式，实测值超过基准才扣分。评分配置和计算集中在两版前端各自的 `src/model.ts` 的 `config` 和 `score()`。修改时保持两个文件一致。量纲、基准值及报警值为参考值，正式使用须按铭牌、规程和专业意见核准。

系统按台账中设备所属分组的类型自动匹配权重。排污泵、变压器和高压进线柜采用「给排水 / 供配电」，消防泵采用「消防」，电梯采用「电梯」。弱电类设备采用「弱电智能化」，其他未匹配的类型采用通用模板。新评估按当前类型取权重，历史记录保留保存时的模板和分数。

| 模板 | D1 运行参数 | D2 可靠性 | D3 维保 | D4 巡检 | D5 寿命 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 给排水、供配电 | 30% | 25% | 20% | 15% | 10% |
| 电梯 | 35% | 20% | 25% | 10% | 10% |
| 消防 | 15% | 20% | 30% | 25% | 10% |
| 无在线监测通用 | 0% | 35% | 30% | 25% | 10% |
| 弱电智能化 | 25% | 30% | 20% | 15% | 10% |

设 R(x) = 100 × min(1,max(0,x))，各维度最低为 0 分。所有百分比按 0–100 数值输入。

- D1 以温度、振动、额定电流占比、压力偏差为例，基准与报警点分别为 60/85、1.8/4.5、70/105、5/20。令 h = max(0,(实测−基准)/(报警−基准))。单项分 = max(0,100−70 min(h,1)−30 max(0,h−1))，子权重 30%、30%、20%、20%。
- D2 = 0.4 R(1−年故障次数/4) + 0.3 R(MTBF/3000) + 0.3 R(1−停机率/5) − min(30,10 × 90 天重复故障数)。
- D3 = 0.4 R(保养完成率/98) + 0.3 R(按期完成率/95) + 0.3 R(整改率/100)。
- D4 = 0.6 × 巡检执行率 + 0.4 × 隐患闭环率 − 2 × 一般隐患数 − 5 × 较大隐患数 − 20 × 重大隐患数。
- D5 = R((1−已用年限/设计寿命)/0.5) − min(15,5 × 大修次数)。不根据役龄推算耗损率。

**最终分 = 四舍五入至 1 位小数的 min(封顶分, max(0, Σ各维度分 × 各自权重 − 时间扣分 − 补充扣分))。** 正常封顶 100。若该设备上次评估已记录触发安全红线，沿用 49 分上限，并在评估页显示原因。时间扣分为保养超期每天 0.2、隐患逾期每条 0.5，分别最多 10 分。

为覆盖新增指标，以下为本次 Demo 另设的可调补充扣分，每项最多 10 分。都在 config.extra 配置，附表原公式未规定这些系数。

| 因素 | 扣分 |
| --- | --- |
| 耗损 | max(0,人工耗损率−30) × 0.15 |
| 能耗 | 最近统计周超出最近边界的幅度百分数 × 0.2。区间内为零，缺数据时可手工估值并备注 |
| 时长 | max(0,累计运行小时/设计运行小时−0.5) × 20 |
| 告警 | 近 90 天一般 × 0.5 + 较大 × 2 + 重大 × 5。预填时忽略已忽略预警，耗损 ≥90% 暂定重大，其余耗损暂定较大，能耗和巡检告警为一般。分级次数允许人工校正 |

评分 ≥85 常规巡检，70 至不足 85 加密巡检并提示下次维保重点检查，50 至不足 70 自动生成 7 天内处理的检修工单，低于 50 生成两条站内模拟通知并发起大修或报废评估。系统按保存时的快照执行联动。运行状态变更、维修复核和处置结论均可追溯。

## 文件清单

### 分时段能耗和告警问诊

| 范围 | 新增 | 修改 |
| --- | --- | --- |
| CloudflarePages | energy-demo.js、test-energy.mjs | bootstrap.sql、worker.js、read.js、engine.js、context.js、inspection-demo.js、src/browser-store.js、test-inspections.mjs |
| DeviceOps | energy_demo.py、test_energy.py | main.py、weekly.py、inspection_demo.py、ai.py、test_demo.py、test_inspections.py |
| 两版前端各自的 src 目录 | energy-series.js、energy-series.d.ts、questions.ts | Weekly.tsx、weekly.css、Consult.tsx、diagnosis.ts、Dialog.tsx、Pages.tsx、Dashboard.tsx、data.ts、care.css |
| 说明 | 无 | 根目录和两版 README.md、docs/implementation.md |

### 单机巡检与巡检告警

| 范围 | 新增 | 修改 |
| --- | --- | --- |
| CloudflarePages | inspection-demo.js、test-inspections.mjs | bootstrap.sql、context.js、ai.js、src/browser-store.js、README.md |
| DeviceOps | inspection_demo.py、test_inspections.py | main.py、ai.py、README.md |
| 两版前端 | 无 | 各自 src 目录中的 Dashboard.tsx、Dialog.tsx、Pages.tsx、data.ts、care.css |
| 项目说明 | 无 | README.md、docs/implementation.md |

### 模型生成的五步报告

本次更新沿用问诊路由和 care 记录，无新增数据表。在线响应中，report.causes 包含 name、confidence、features、action，分别为候选名、模型估计值、鉴别特征与对应处置。safe 保存安全要求，checks 为按顺序排列的检查项，close 为试运行和闭环建议。归档时将模型判断和上述内容写入原有 payload.report 文本，保留历史记录兼容性。

| 范围 | 修改的文件 |
| --- | --- |
| 两套前端 | src/diagnosis.ts、src/chat.ts、src/Consult.tsx、src/consult.css |
| CloudflarePages | ai.js、test-ai.mjs、test-care.mjs、README.md |
| DeviceOps | ai.py、test_ai.py、README.md |
| 项目说明 | README.md、docs/implementation.md、docs/consult.png |

### 数据库问诊与可查证引用

| 范围 | 新增 | 修改 |
| --- | --- | --- |
| 两套前端 | chat.ts、consult.css | Consult.tsx、Health.tsx |
| CloudflarePages | ai.js、context.js、test-ai.mjs | read.js、worker.js、src/browser-store.js、README.md |
| DeviceOps | ai.py、test_ai.py | main.py、run.py、README.md |
| 项目说明 | — | README.md、docs/implementation.md、docs/consult.png |

### 此前能耗与健康评估改动

下表中的前端路径分别以 `CloudflarePages/src/` 和 `DeviceOps/frontend/src/` 为根目录。两套独立源码包共享业务口径。打分工作簿、运行数据库、通知密钥及访客输入均未加入源码仓库。

| 范围 | 新增 | 修改 |
| --- | --- | --- |
| 两套前端 | Advice.tsx、Consult.tsx、Health.tsx、care.css、cases.json、diagnosis.ts、model.ts、service.ts | Dashboard.tsx、Dialog.tsx、Pages.tsx、Weekly.tsx、data.ts、main.tsx、weekly-model.js、weekly-model.d.ts |
| CloudflarePages | src/browser-store.js、src/browser-store.d.ts、static-build.mjs、test-care.mjs | engine.js、read.js、worker.js、package.json、tsconfig.json、README.md |
| DeviceOps | care.py | frontend/src/style.css、frontend/tsconfig.json、main.py、store.py、weekly.py、run.py、test_demo.py、README.md |
| 根目录与文档 | docs/implementation.md、docs/consult.png、docs/health.png | README.md、.gitignore、docs/dashboard.png、docs/devices.png、docs/weekly.png、docs/inspection.png |

## 验证

- 在 CloudflarePages 下执行 `npm ci`、`npm run build`、`npm run build:static`、`node test-care.mjs`、`node test-ai.mjs`、`node test-inspections.mjs` 和 `node test-energy.mjs`。
- 在 DeviceOps/frontend 下执行 `npm ci`、`npm run build`。在 DeviceOps 下安装 requirements.txt、pytest 和 httpx 后执行 `python -m pytest -q test_demo.py test_ai.py test_inspections.py test_energy.py`。
- 在独立测试库验证三种运行方式的追问归档、批量基准、低值标记、超限复核、节能建议引用、设备类型与权重匹配、四档评分、维修复核、模拟通知、状态持久化、二维码和 JSON/CSV 导出。公开站用两种异响描述验证模型报告，按实际调用量计费，未回写测试工单或档案。独立测试库回放模型响应，验证两次追问、快速重试、回写、证据快照和两种导出。纯静态版验证无模型时只显示记录摘要。

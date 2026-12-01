# BMS 设计师销售提成错因只读审计

- 任务：`b-20261125-bms-commission-audit`
- 日期：2026-11-25
- 基线：BMS `63ac9b17b5bf9de20301afb34ee0c79045cf30a3`；service `b13d18cfea872512c894470868beeea8d109d60f`
- 边界：只读代码与既有接口证据；未修改目标仓库、未写数据库、未发布。

## 1. 核心结论

当前提成不是按“支付/退款凭证事件”记账，而是在查询月报时按**已完成审批流程 + 项目成本记录**动态汇总。它因此缺少统一的凭证唯一性、逐笔实际收款月、退款事件和人员/费率快照。

以下根因均为代码机制证据；9月、10月具体差额分别由哪些机制贡献，仍需生产数据逐笔对账，不把样本重复挂账直接等同于全部提成差额。

## 2. 真实计算链

1. 页面 `/approval/flow/designer/cost/record/list/new`：`bms/src/main/resources/static/views/report/finance/designer_month_cost_report.html:174-195`。
2. BMS 按部门调用全职/授权接口：`bms/src/main/java/com/ecog/web/bms/controller/ProjectApprovalFlowController.java:579-628`。
3. service-project 入口：`service/service-project/src/main/java/com/ecog/service/project/api/ApprovalFlowController.java:745-769`。
4. 计算类：`ProjectRoyaltyCalculator.java:57-83`（全职）、`127-163`（授权）。
5. 核心 SQL：`service/service-project/src/main/resources/mapper/ProjectApprovalFlow.xml:231-289`，连接 `project_approval_flow`、`project_cost_record`、`project_info`、`project_cost_detail` 后求和。
6. 明细/导出也是实时查询，不读取独立提成账：`ApprovalFlowServiceImpl.java:2187-2229,2292-2334`。

## 3. 已证实的错因

| 编号 | 机制 | 代码证据 | 业务影响 |
|---|---|---|---|
| A | 主提成 SQL 不按企微交易号/小店订单号去重，直接汇总流程的 `pay_sku_amount` | `ProjectApprovalFlow.xml:231-289`；`project_approval_flow_payment.sql:15-17` 仅约束 `(flow_id,transaction_no)` | 同一凭证若形成多条已完成、非零且被统计的流程/成本记录，会重复计提；放大单位是流程/成本记录，不是合同数本身 |
| B | 类型10使用 `project_info.sign_date` 作为月份，其他类型才用 `paf.pay_date` | `ProjectApprovalFlow.xml:236-252,262-285` | 签约月与首收款月不同会错月；多笔跨月收款可能整体归入一个流程月 |
| C | 多企微交易号确认时流程只保存最早支付时间 | `bms/.../SaleOrderController.java:620-625` | 各凭证实际 `pay_time` 没进入提成 SQL |
| D | 电商兜底 `flow_type=5` 不在全职/授权统计的 `10/11/12/50` 内 | `ProjectServiceImpl.java:2548-2573`；`ProjectRoyaltyCalculator.java:60-63,130-133` | 仅有类型5的收款必被排除；但不能直接追加5，需先防止与类型10同凭证重复 |
| E | 企微查询优先返回 `bill_type=0`，退款列表/独立退款动账未进入提成 | `WorkWechatServiceImpl.java:389-407`；`WechatExternalPayBill.java:115-137` | `totalRefundFee` 仅作 DTO 映射，不形成退款月冲减 |
| F | 人工 `project_refund` 没有原支付交易号，审批完成不写提成事件 | `ProjectRefund.java:19-41`；`ProjectRefundServiceImpl.java:91-152` | 渠道退款、人工退款、负变更之间无法统一防重 |
| G | 产品人员取当前 `project_designer_id`，授权费率取当前 `cost_detail`，全职阶梯在前端 JS | `ProjectApprovalFlow.xml:236-246,262-280`；`designer_month_cost_report.html:581-598` | 历史结果可能随当前人员/费率漂移，月报与导出存在算法不一致风险 |

保留边界：类型50的负数变更可能形成负产品额，不能说系统所有退款都绝不冲减；问题在于没有按原支付凭证和实际退款月统一核算。

## 4. 与本次样本的关系

**2026-11-25 补充实证（生产库只读抽取，19 个项目/19 条收款成本记录/19 条流程/7 张报价单）：**

- 依依 9–10 月的 7 笔企微“电商首付”（SO2609045374、SO2609148762、SO2609217921、SO2610207002、SO2610218745、SO2610238374、SO2610287185）在 `project_approval_flow` 中**全部为 `flow_type=5`**，且每个项目仅此一条流程，产品额合计 22,560.05（9 月 14,311.05，10 月 8,249.00）。它们不在 `ProjectRoyaltyCalculator.java:60-63,130-133` 的 `10/11/12/50` 范围内，因此现行月报必然不计入。根因 C（类型 5 漏算边界）在本样本上由“代码机制”升级为“数据实证”。
- 12 笔小店收款均为 `flow_type=10`；其中 5 个订单号分别挂在 2/5/6/3/4 个合同上（共 20 条），去重后保留 5 笔，与用户“同一凭证只算一笔”口径一致。
- 6 笔的签约日与实际收款日不是同一天（均在同一月），印证根因 B 的月份字段取值与实收不一致，但本样本未产生跨月错位。
- 小店收款成本记录的 `pay_sku_amount` 等于整笔到账（SO2610216471 含运费 84.00），整装/零售拆分字段均为 0。

- 小店同号收入会生成 `pay_sku_amount=amount` 和类型10流程，存在进入提成的明确条件链：`ProjectServiceImpl.java:1251-1266,1272-1296`。
- 但仍需35条原始记录对应的流程、成本、支付明细与月报结果，才能认定它贡献了多少差额。
- `SO2610287185` 原收款450元保留在10月；2026-10-30仅为申请；关联 `bill_type=1` 退款动账 `pay_time=2026-11-12 14:01:24`，按用户拍板规则在11月直接冲减150元，10月不回改。
- 该时间字段在报告里称“退款动账时间（账单 pay_time）”，不冒充尚未独立证明的渠道银行到账时间。

## 5. 最小通用改造方向

1. **统一收款凭证**：以 `project_approval_flow_payment` 为可用基础，将销售订单、变更、快速收定金和小店订单归一为 `(channel,transaction_no)` 唯一凭证；业务关联与凭证分离，一流程允许多凭证，分配总额不得超过原凭证产品额。
2. **逐凭证归月**：使用各凭证 `pay_time`，不再用签约日或流程最早时间；类型5在月报、明细、导出中一致处理，同时按凭证去重。
3. **独立退款事件**：保留原收款，新增 `REFUND=-实际退款金额`，按实际退款月入账；记录退款唯一号、原交易号、成功状态、完成时间。缺完成时间或原交易关联时进入异常队列，禁止用申请/查询时间代替。
4. **统一算法与快照**：月报、明细、导出共用同一事件查询；全职阶梯下沉后端；冻结设计师、费率、来源流程。已结算原月保留，退款月生成负向调整。
5. **历史数据先对账**：重算采用预览/差异/审批调整，不直接删除或覆盖已结算结果。

## 6. 上线前必须补齐的数据证据

- 35条原始记录→19笔凭证→流程/成本/支付明细→合同/项目/设计师→月报的完整映射。
- 仅类型5的已完成收款数量、金额，以及5与10同凭证并存情况。
- `SO2610287185` 的10月、11月报表和全部正负流程，排除已经人工冲减。
- 生产库真实索引、`work_date` 期间边界、历史缺号数据。
- 原始退款唯一号、状态、多次退款关系与可验证完成时间。

## 7. 最低回归门槛

同凭证跨合同/项目/流程及并发只计一次；不同渠道同号不混；一流程多码同月/跨月；签约月与首收款月不同；仅类型5；450/150跨月样本；申请中/失败/缺完成时间不自动入账；多次退款与重复同步幂等；原月已结算且退款月允许负基数；人员/费率变更不改历史；负变更与渠道退款不双冲；月报、明细、导出一致及阶梯边界。

两个目标模块当前未发现对应 `src/test` 测试目录，需补建自动化回归。

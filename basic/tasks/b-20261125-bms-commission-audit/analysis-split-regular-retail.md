# 整装产品额 / 零售产品额口径核查记录

- 记录时间：2026-11-25
- 关联任务：依依 2026 年 9-10 月收款核验（b-20261125-bms-commission-audit 同期工作）
- 性质：只读代码核查 + 生产库只读抽样；未改代码、未写数据库。

## 一、用户补充口径（原话）

> 整装产品额和零售产品额能算出来吗，quote_order表不是有 `sku_price` decimal(12,2) NOT NULL COMMENT '商品总价',
> `retail_sku_price` decimal(12,2) DEFAULT NULL, 后面是零售总价吧

> 好的，你记录下，另外每一笔收款的产品价格和零售价格又是额外算的，好像现在的收款记录只算了总的产品；数据库都在8上

## 二、代码口径（已读实，file:line 为 service 仓库基线 b13d18cf）

| 事实 | 证据 |
|---|---|
| `quote_order.sku_price` 只累加**建材（自动下单采购）+ 植物**的折后金额，不含零售 | `service-bim/.../QuoteServiceImpl.java:353-358,430`；`SkuPurchaseTypeEnum`: AutoPurcase=1、Plant=10、ForSale=5（零售） |
| `quote_order.retail_sku_price` 单独累加**零售**金额，没有零售时为空/0 | `QuoteServiceImpl.java:382-384,432` |
| 产品原价 = `sku_price` + `retail_sku_price`，两者是并列相加关系，不是包含关系；整装 ≠ `sku_price − retail_sku_price` | `QuoteServiceImpl.java:506,1196,1354`；`SchemeServiceImpl.java:428`；`SaleOrderServiceImpl.java:1538-1551`；前端 `case_project_detail.html:499` 为 `sku×折扣 + 零售 + 其他费用` |
| 表注释“商品总价”与代码口径不一致：以代码为准，`sku_price` 实际是整装产品原价 | 待第三节数据抽样印证 |
| 建项目时：折后产品总额 = 签约金额 − 非产品费用；再按原价比例拆成 `project_info.regular_sku_price`（整装）与 `ecommerce_sku_price`（零售，取差额） | `SaleOrderServiceImpl.java:1554-1607` |
| 普通收款流程每笔都会算 `pay_sku_amount_regular` / `pay_sku_amount_ecommerce`（动态结转池按比例） | `service-project/.../ApprovalFlowServiceImpl.java:1892-1991` |
| 小店订单记收入入口只写总产品额 `pay_sku_amount=amount`，**不写整装/零售拆分** | `ProjectServiceImpl.java:1251-1270` |
| 提成月报 SQL 汇总时使用 `pay_sku_amount_regular` / `pay_sku_amount_ecommerce` | `ProjectApprovalFlow.xml:233,239,266-267` |

## 三、结论（数据抽样前）

- 整装产品额、零售产品额可以算，但每笔收款需要**按比例额外计算**，与用户补充一致。
- 计算口径：整装 = 本笔产品额 × 整装原价 ÷ (整装原价 + 零售原价)，零售 = 本笔产品额 − 整装；比例来源优先取该笔收款对应项目/报价单的系统值。
- 系统里已有的每笔拆分字段（`pay_sku_amount_regular` / `pay_sku_amount_ecommerce`）仅对走过普通收款流程的记录有值，小店收款记录为空，不能直接取用。
- 数据抽样结果与逐笔回填规则见第四节（回填后补记）。

## 四、数据抽样与回填结果（2026-11-25，生产库只读）

抽样范围：依依 2026 年 9–10 月 19 笔收款对应的 19 个项目、19 条收款成本记录、19 条审批流程、7 张报价单。

| 核对项 | 结果 |
|---|---|
| 报价单口径 | 7 张报价单全部满足 `sku_price + retail_sku_price + 其他费用 + 直减 = total_price`（差额 0.00）；其中 4 张 `sku_price=0` 而 `retail_sku_price>0`，直接证伪“零售是 sku_price 的一部分” |
| 企微收款（7 行） | 系统每笔拆分值 `pay_sku_amount_regular/_ecommerce` 均有值，且与“产品额×原价比例”逐笔一致；产品额 = 签约金额 − 非产品费用 |
| 小店订单（12 行） | 项目无报价单关联（`scheme_id`、`qo_id` 为空），整装/零售字段均为 0；系统收款记录把整笔到账记为产品额 |
| 小店运费 | 12 单中仅 SO2610216471 有运费 84.00 元（实付 2383.00），产品额由 2383.00 改为 2299.00；其余 11 单运费为 0 |
| 月份归属 | 19 行表格日期全部等于渠道实际支付日 |
| 流程类型 | 7 笔企微“电商首付”全部为 `flow_type=5`（9 月 3 笔 14,311.05，10 月 4 笔 8,249.00），均不在现行提成月报统计范围内，与《03_产品额计算体系》§5.4 已知问题 1 一致 |

用户拍板规则（原话见第一节）：小店单子全算零售；小店收款金额＝订单总价，产品额＝收款金额 − 运费，运费写入备注。

回填结果：9 月产品额 27,703.05（整装 1,458.13 / 零售 26,244.92）；10 月 20,047.27（480.00 / 19,567.27）；11 月冲减 150.00。表格版式由用户自行整理，执行侧不再写入。

完整口径已固化为业务标准文档：`D:/javacode/yotin/document/01_业务功能/04_变更与结算专题/04_设计师提成收款数据计算标准.md`，文档内全部数字经 `check_archive_doc.py` 与留存证据逐项核对 26/26 通过。

## 五、过程问题（如实登记）

- 列环境变量名时命令只去掉了等号后的内容，`yotin-project.env` 中多行的微信支付私钥/公钥被输出到本会话命令结果；未使用、未保存、未外传，已当场告知用户，是否轮换由用户决定。后续读取 env 文件只按键名过滤（`^[A-Z_]+=`）且不回显任何值。
- 曾计划统一整理两份表格版式，用户随后表示自行整理，执行侧停止写入该表格。

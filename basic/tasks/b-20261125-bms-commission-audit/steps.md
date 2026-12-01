# 步骤清单（b-20261125-bms-commission-audit）

**方案状态：** 用户指定“先 ChatGPT 讨论→只读代码取证→形成改造方案，不改码”。R1/R2 规划讨论已完成；S2 代码审计已完成并形成 `analysis.md`；S3 正在以实际证据交 ChatGPT 复核。节点自主推进授权适用，DEC-010 红线不变。

## S1 ChatGPT 规划讨论（已完成）

①本步骤目标：在读取实际提成代码前讨论全链路审计顺序、候选错因、通用改造及跨月退款规则。

②修改文件：`phase0/tools/brief_bms_commission_audit_r1.txt`、`brief_bms_commission_audit_r2.txt`；`phase0/logs/dispatch-2026-11-25T07-57-12/`、`dispatch-2026-11-25T08-05-39/`；本任务包。

③修改内容：R1=920B，新独立会话 `6b069510-5a18-83ec-a00f-189fd24daefc`；R2=978B，经 `--session-result` 回到同一会话。两单均 `--no-update-pointer`，FIFO 串行，marker 均原样回显。R2 固定规则=收款产品额保留原收款月，成功退款按实际退款月冲减；申请中/失败不冲减，多次退款逐笔处理。

④执行结果：ChatGPT 要求先证明重复挂账是否进入提成链路，不直接认定根因；跨月采用正向收款事件+退款月负向事件，已结算原月用调整/冲正而非覆盖。实际样本=10月收款450元，11月退款动账150元，11月冲减150元。

⑤测试结果：派单2/2 COMPLETED；零重发、零补采；reply 字节数24289/14281；SHA256复核=`2b17ffe6c7f9744fbe888c50011bb7c4b180b95fb80d74d02cb4733cf25e9253`、`e5d98a5a6785a0884f5d14f63e908aa0ee3101a777a45ec154c79e130f8d2b04`。代码测试=NOT_APPLICABLE（只读规划）。

⑥验收证据引用：`phase0/logs/dispatch-2026-11-25T07-57-12/` 与 `dispatch-2026-11-25T08-05-39/`；包内副本=`acceptance/reply-plan-r1.txt`、`reply-plan-r2.txt`；reply SHA256=`2b17ffe6c7f9744fbe888c50011bb7c4b180b95fb80d74d02cb4733cf25e9253`、`e5d98a5a6785a0884f5d14f63e908aa0ee3101a777a45ec154c79e130f8d2b04`。**验收结论：PASS（限规划讨论，不代表代码实施验收）。**

## S2 当前提成链路只读审计（已完成）

①本步骤目标：定位真实提成入口、计算服务、SQL、持久化、人员/月份归属及退款链路；用 file:line 区分已证实根因、候选假设和缺口。

②修改文件：目标仓库零修改；新增本任务包 `analysis.md`。

③修改内容：核实动态汇总链、凭证未去重、签约月/最早时间错月、类型5漏算边界、退款事件缺失、人员费率漂移；明确生产差额仍需逐笔数据验证。

④执行结果：`analysis.md` 已成稿；主会话复核关键 `ProjectApprovalFlow.xml:231-289`、`ProjectRoyaltyCalculator.java:57-163`、`WorkWechatServiceImpl.java:389-407`、`ProjectServiceImpl.java:2548-2573`。

⑤测试结果：静态只读分析+主会话关键点复读；未运行被测代码，未写数据库；目标仓库测试=NOT_APPLICABLE。

⑥验收证据引用：`analysis.md`；`phase0/logs/dispatch-2026-11-25T08-24-21/`；reply SHA256=`8247a5fa25f59ccaa5ca2160058b1ae3a28e29de029614dad31a93fafa74d172`；包内=`acceptance/reply-evidence-r3.txt`。ChatGPT 对 A-E 均 CONFIRM，且声明仅复核证据链、未直读 Git。**验收结论：PASS（限只读代码机制与证据链；生产差额待数据验证）。**

## S3 证据复核与改造方案（已完成）

①本步骤目标：将 S2 的实际 file:line 与样本证据交 ChatGPT 复核，形成最小通用改造建议和测试清单。

②修改文件：新增 `proposal.md`；新增 `phase0/logs/dispatch-2026-11-25T08-24-21/` 及验收副本。

③修改内容：R3=1199B，同原独立会话 FIFO 派发；方案采用 M0对账→M1凭证→M2退款→M3核算+快照→M4并行试算与切换；不直接停旧SQL、不单独追加类型5、不预设四张物理表。

④执行结果：R3 COMPLETED，reply 17287B；形成 `proposal.md`，固定450/150跨月样本、切换异常0门槛与最低回归组。

⑤测试结果：派单发送/归属/采集通过；reply SHA256复核一致。ST-05首检曾指出S1缺规定格式 reply SHA256/PASS，已修正；终检结果见后续检查日志。代码测试=NOT_APPLICABLE（无代码变更）。

⑥验收证据引用：`phase0/logs/dispatch-2026-11-25T08-24-21/`；reply SHA256=`8247a5fa25f59ccaa5ca2160058b1ae3a28e29de029614dad31a93fafa74d172`；`proposal.md`。**验收结论：PASS（只读方案；不构成实施或发布授权）。**

## S4 数据口径复核与标准存档（执行完成，待用户确认）

①本步骤目标：逐行复核提成基础数据的全部取数规则，并固化为业务标准文档供后续每月照做。

②修改文件：`analysis-split-regular-retail.md`；业务文档 `D:/javacode/yotin/document/01_业务功能/04_变更与结算专题/04_设计师提成收款数据计算标准.md`（新增）与 `BMS提成错因审计与改造建议_20261125.md`（同步 proposal）；`07_财务与审批.md` 增加一行索引；`proposal.md`、`delivery.md`、`analysis.md` 补充实证。

③修改内容：规则=同一凭证同一笔（挂多合同去重+同笔多企微交易号合并）；收款金额与月份取渠道；企微产品额取系统等效产品额、小店=实付−运费；小店全零售、企微按报价单比例拆整装；退款月冲减、原月不回改；标注规范与复核清单。业务代码未改。

④执行结果：19 行逐行复核无差异；9 月产品额 27,703.05、10 月 20,047.27、11 月冲减 150.00。标准文档落盘 sha256=`3f7e458e1218ab586299468e676ae8ab3211c9ecf64711cb48ac06a2f8277bb6`（磁盘原始字节，LF，16771B）。

⑤测试结果：`verify_rules_for_archive.py` → ROWS=19 PROBLEMS=无；`check_archive_doc.py` → 26/26 PASS（文档内汇总数、19 行明细、去重表、流程类型金额均与留存证据逐项一致）。

⑥验收证据引用：`logs/yiyi-payment-verification-20261125/evidence/verify-rules-for-archive.txt`、`check-archive-doc.txt`、`db-split-*.json`。本步无 ChatGPT 派单，验收人为用户本人（其要求"整理存档，作为后续的参考标准"）。**当前状态：待用户确认，不自我宣布 PASS。**

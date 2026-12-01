# 任务书：BMS 三项生产问题（登录互踢 / 三方价格 / 0元变更单审核）

- 任务ID：`b-20261127-bms-production-triage`
- 日期：2026-11-27
- 需求原文：见 `requirement.md`（保留用户原话，不加工）。
- 选定版本：Standard
- 任务等级：S3
- 选型理由：三项真实生产问题，跨 `bms-acl`、`bms-ui` 与三方业务数据，需要规划复审、独立验收、ST-01/ST-05 和严格发布边界。
- **批准依据：** 用户原话“用AIEO标准版开发任务”；按 AGENTS.md 节点自主推进授权执行，DEC-010 高危红线仍留用户本人拍板。
## 执行模式

单任务内按 P0→P1→P2 串行推进（M1）；P0若因证据通道挂起，须经ChatGPT会商并保留BLOCKED，不得冒充通过。不同业务仓使用独立任务分支和干净worktree，不借多worktree绕过验收。

## 目标落点（涉码任务强制登记）

| 工作流 | 目标仓库（本地 / 远程） | 目标分支 / 工作目录 | 动工基线 |
|---|---|---|---|
| P0 | `D:/YotinGarden/bms-ui` / `https://github.com/YotinGarden/bms-ui.git` | `task/bms-zero-change-audit-hotfix` / `D:/YotinGarden/.worktrees/bms-zero-change-audit-ui` | `1a0742d6caa1471473dd8c917543df43e282f1b5` |
| P1-ACL | `D:/YotinGarden/bms-acl` / `https://github.com/YotinGarden/bms-acl.git` | `task/bms-multi-device-login` / `D:/YotinGarden/.worktrees/bms-multi-device-login-acl` | `07fa35463d478716c51fd5a291c82a39aaaa96fd` |
| P1-BMS-Cookie | `D:/YotinGarden/bms-ui` / `https://github.com/YotinGarden/bms-ui.git` | `task/bms-multi-device-login-ui` / `D:/YotinGarden/.worktrees/bms-multi-device-login-ui` | P0 `98c71c017acde67eaafbc5f61d8607ecdb610d19`，避免后续UI发布覆盖P0；两改动独立commit/验收 |
| P2 | 无业务代码落点；仅AIEO任务夹只读脚本与报告 | `basic/tasks/b-20261127-bms-production-triage/runtime` | 相关现有生产源码只读 |


## 执行者理解（与需求原文分开）

1. **P0 变更单审核：** 先恢复【项目变更-保利世博天悦2-17-101(SO2610125369)-Dominic】对应流程的可审核性，再验证非零变更单、已完成/已驳回流程不倒退。只做最小 UI 热修，不改审批状态机，不把未发布 Er+F 代码混入热修。
2. **P1 多设备登录：** 去除 ACL 登录时按 `user_id + app_id` 删除全部旧 token 的互踢行为；允许 PC/手机等 token 并存，以各 token 的 `expire_time` 和 Cookie 失效为重新登录边界；退出登录只吊销当前 token。不得降低既有接口认证要求。
3. **P2 价格同步：** 首次仅只读抓取微信小店、聚水潭、BMS 三方价格并输出不匹配清单与口径说明，供用户讨论；**不执行任何同步写入**。2026年以后数据以聚水潭为准，老数据须核实；小店在售优先、小店缺失时聚水潭补充是后续同步方案输入，不在首操作中写数据。

## 已确认的开工事实

- 最后生产发布（2026-11-25）：BMS UI=`1a0742d6caa1471473dd8c917543df43e282f1b5`；service=`28611b52d4f7dc5290c9a1692a88a076f468fead`。Er+F 的 service `a0789c11` / UI `342791f9` 未发布。
- 目标流程 `5610`：`flow_type=50`、`flow_status=12`（待PM审核）、`amount=0.00`。nginx 14:11–14:18 多次 `GET /approval/flow/5610/get` 均 200，零次 `POST /approval/flow/5610/pmAudit`。
- 单条详情经 `ProjectApprovalFlowDTO.from()` 明确设置 `flowOper`；`status=12` 对应 `pmAudit`，排除详情接口漏字段。
- 生产 UI 祖先提交 `084728d8` 在 `finance_project_other_detail3.html` 中对 `flowType=50 && amount=0` 执行 `$("#receiveCard").hide()`；同意/驳回按钮位于该卡片内部，故同时被隐藏。
- ACL `userLogin()` 与 `qywxLogin()` 均在签发新 token 前按 `user_id + app_id` 删除全部旧 token；这是跨设备互踢的直接代码原因。企微免登 token 当前有效期 `100000000` 秒。
- 他人 WIP：`bms-service` 工作区 7 文件、`bms-document stash@{0}` 均不属于本任务，勿动勿提交。业务变更从干净 worktree/commit 构建。

## 验收目标（规划复审后冻结）

| 工作流 | 可观察验收结果 |
|---|---|
| P0 0元变更单审核 | 0元、待PM审核的变更单显示“同意/驳回”；同意可发出 `/approval/flow/{id}/pmAudit`；在dev真实验证0元12→99且无虚假收款、驳回路径保持；非零变更单收款展示不变；99/-10 不显示操作按钮；未登录请求仍被既有拦截器拒绝；只改最小 UI 文件并绑定完整 commit |
| P1 多设备登录 | 同用户同应用连续及真实并发登录后多个 token 均有效；新账密/企微 token 与BMS主Cookie统一30天（2592000秒）；所有入口共用 `UserToken.isValid(Date now)`，过期/NULL/吊销均拒绝；logout只吊销当前token；同名Cookie遍历不倒退；编译、集成测试与双浏览器验证通过 |
| P2 三方价格首查 | 形成可复核的三方商品/SKU价格不匹配清单（匹配键、三方价格、差异、来源时间、2026年前后口径、异常原因）；不扩成订单优惠/退款/运费全量审计；无法读取的来源如实 BLOCKED；零同步写入 |

## 步骤清单（S1-R2 有条件通过设计，按约束冻结）

1. S0 三问题只读诊断与基线固定（已完成事实采集）。
2. S1 ChatGPT 规划复审：确认 P0 最小热修、P1 token 兼容边界、P2 只读首查范围。
3. S2 P0：从生产 UI `1a0742d6` 建独立热修分支，修复按钮隐藏、测试、独立验收。
4. S3 P1：从 ACL `07fa354` 与P0 UI `98c71c01` 建独立任务分支，实施多 token 并存、安全随机ID、统一有效期判断及30天新会话，验证登录/退出/过期/并发/Cookie。
5. S4 P2：只读抽取三方价格与差异报告；同步方案另行讨论，不实施写入。
6. S5 文档闭环、ST-05、delivery、decision-log；main/master 合并、推送和生产发布逐项留用户拍板。

## 优先级：高（P0 当日生产阻塞优先）

## 任务状态

| 字段 | 值 |
|---|---|
| 当前状态 | 阻塞 |
| 当前步骤 | S2 P0完整证据验收HOLD；按用户指令暂停后续操作，交接后先复审再执行 |
| 最终结果 |  |

## 开工核对与经验防错

| 经验/纪律 | 本任务动作 |
|---|---|
| L-014 | push/网络异常先走 `toolkit/check-push.mjs` 与环境档案，不手工猜代理 |
| L-017 / ST-01 | 申报绑定完整40位 commit、完整 diff 和最终证据；检查项变化同步更新断言 |
| L-018 | 派单采集 fail-closed 禁重发；按归属三件套补采；会话迁移时更换 UUID |
| L-019 | 同一问题接近第三轮返工即停止常规整改，三方会商并交用户 |
| ST-05 | 每步派单验收前运行检查器并保存实际输出，有缺口先处理 |
| DEC-010 | main/master 合并、生产发布、生产数据删除均须用户本人拍板 |
| 敏感信息 | DEV_DB_PASSWORD 仅经环境变量；凭证/token/私钥不入脚本、证据或 Git |

# 会话交接包：BMS 三项生产问题（P0审核 / P1多登录 / P2价格首查）

**生成时间：** 2026-11-27  **生成者：** ZCode 开发会话  
**任务包：** `D:/AIEO/basic/tasks/b-20261127-bms-production-triage/`  
**当前总状态：** P0 完整验收 HOLD；P1 实施复核R1后材料已补齐、测试未运行；P2 正式报告已生成并独立验收PASS。无生产发布、无生产写操作、无master合并。

## 0. 用户最新指令（最高优先级）

用户2026-11-27明确：

> 不要想着一次性处理完，先跟chatgpt讨论怎么做并存档结论和方案再操作，免得后面token用完了，下一个模型没法接

因此下一会话必须先阅读本包、`task-brief.md`、`steps.md` 和相应ChatGPT reply，再按各工作流的“下一动作”执行。不得为赶进度跳过讨论、证据或验收；不得把本地测试写成生产验证。

## 1. 目标与三项边界（决策）

1. **P0 变更单审核：** 恢复0元变更单待PM审核按钮，仅单HTML热修，不改后端状态机、不混入未发布Er+F。
2. **P1 登录互踢：** 多设备多场景token并存；新账密/企微token与BMS主Cookie统一30天=2592000秒；所有认证入口共用同一有效期规则；logout只吊销当前token。
3. **P2 价格同步：** 首操作仅抓微信小店/聚水潭/BMS商品SKU价格差异供讨论，零同步写入；2026+以JST为权威候选，老数据人工核实。不是订单退款/优惠全量审计。

DEC-010持续有效：推送业务分支、master/main合并、生产发布、生产数据删除/修改均须用户本人明确批准。节点自主授权不解除这些红线。

## 2. 已完成事项（事实）

### P0 根因与本地修复

- 生产流程5610：flow_type=50/status=12/amount=0。nginx只发现详情GET，无该单pmAudit POST；另一单5608的pmAudit于14:53:35返回200，证明同类路由可达。
- 生产jar内 `finance_project_other_detail3.html` 与生产基线 `1a0742d6caa1471473dd8c917543df43e282f1b5` SHA256一致：`4f80eb471d151872119e9552d96d82ed60373491db6e6097a04e91b501d32e9d`。
- 根因：`amount=0`时隐藏`#receiveCard`，同意/驳回`#divBtnOper`原在该卡内，随父容器隐藏。不是昨天Er+F代码进入生产。
- 修复：把`#divBtnOper`移到`#receiveCard`外、同一layui-form内，其他JS不动。本地独立commit=`98c71c017acde67eaafbc5f61d8607ecdb610d19`，parent=`1a0742d6caa1471473dd8c917543df43e282f1b5`，仅1文件+13/−12，ST-01 PASS。
- 本地浏览器：基线缺陷复现；修复后0元待PM按钮恢复，非零/负数不变，99/-10隐藏，errors=[]；0元同意/驳回分别构造既有pmAudit/reject请求，全部由fixture拦截。
- dev真实后端：专用单2170/flow5198审核12→99、payAmount=0、收支记录ID不变；重复审核BAD_REQUEST且不变；2171/flow5199驳回12→-10；匿名请求FORBIDDEN且不变。
- 完整独立验收=**BLOCKED，不是PASS**：审查方确认修复方向，但未推送commit和原始包无法独立读取。经会商同意挂起，不追加P0代码，待用户批准推送及脱敏证据包后解除。

### P1 根因、生产预检与候选实现（未提交）

- 根因：`UserServiceImpl.userLogin/qywxLogin`均在签发前按user_id+app_id逻辑删除全部旧token。
- 生产ACL只读预检：`user_token`仅PRIMARY(id)，无user+app联合唯一索引；36828行中expire NULL=0。无需历史迁移，不删除历史数据。实际ID查询EXPLAIN走PRIMARY。
- BMS `LoginInterceptor`已逐个校验同名Cookie并调getByToken；但账密与企微主Cookie原来都只有36000秒。
- 按ChatGPT R4修订后的候选实现已写入隔离worktree：
  - ACL `UserServiceImpl`：去两处批删；token改`UUID.randomUUID()`安全随机32位。
  - ACL `UserToken`：`isValid(Date now)`纯函数，NULL、恰到期、过期均无效。
  - ACL `UserController`：账密/qywxOAuth新token统一2592000秒；getByToken/menu/config共用isValid。
  - ACL `AuthInterceptor`：共用isValid；内部服务通道不动。
  - BMS `FrameCookieUtils`/`MobileOAuthController`：主Cookie统一2592000秒，Path/Domain/HttpOnly/Secure等原属性不改。
  - 新增 `UserTokenTest` 与 `MultiDeviceLoginIntegrationTest` 候选测试；企微只mock外部身份接口，token真实写dev库；含真实并发、退出隔离、过期/NULL/吊销/menu/config。
- **上述P1代码未提交、集成测试未实际执行，不能登记完成。** Maven测试编译被旧Nexus依赖解析阻断；任务内临时settings已定位到全局mirror优先级问题，最新将mirror id改为`nexus`以覆盖旧地址，但按用户暂停指令未再执行。BMS两文件编译曾PASS；ACL业务代码完整测试编译尚未PASS。

### P2 三方原始数据抓取（只读事实）

- BMS：`evidence/bms-sku-prices.json`，2203行、有效1266行、有效unique_code无重复；生产库单SELECT+READ ONLY。SHA256=`5c0980e1701d664bfc930d0728e8af8c75d4664673ce5031a2d70856f395a61b`。
- 微信小店：`evidence/wechat-all-products.json`，五店完整，66个在售商品、143个SKU、81个只读请求；shop1=0、shop2=16、shop3=6、shop4=4、shop5=40。真实样本确认映射字段=`skus[*].sku_code`，`out_sku_id`为空；73个映射SKU、70个缺编码SKU（缺编码不参与价格差异汇总）。SHA256=`a025165721cdf1f9df9ab631006cf4c8c6729378e429780d2926d5ac73cd89bb`。
- JST：`evidence/jst-full-price-evidence.json`，complete=true、1950条原始记录、169个请求日志、errors=[]。第一次在第129次请求遇“调用频次超过限制”，保存部分并标不完整；随后断点续跑，跳过已成功请求并完成。未刷新token、未写jst_data、未写业务表。SHA256=`dfaf41c23a9a40cb9668987631b17fea1b2f7ed45b88c2e4527e8c958ade6c82`。
- 比对脚本=`runtime/compare_three_way_prices.py`已用“全量BMS+全量小店+JST已知编码样本”做脚本冒烟，**其588条mismatch等数字不是正式结果，禁止对外引用为最终清单**。正式比对必须使用上面的`jst-full-price-evidence.json`并重新核验。
- 覆盖限制：小店仅status=5在售；JST已覆盖BMS/小店已知编码及2026年modified窗口的普通+组合商品；2026年前从未修改且未被BMS/小店引用的JST独有历史商品无法由本次证明全集，必须披露，不能声称全历史穷尽。

## 3. ChatGPT审查链（原始证据与结论）

所有会话均通过Standard `gpt_dispatch.mjs`，实例`bms-erf`，`--no-update-pointer`保护共享reviewer指针。

| 轮次 | dispatch目录 / reply SHA256 | 可采纳结论 |
|---|---|---|
| 规划R1 | `phase0/logs/dispatch-2026-11-27T06-51-44` / `51f64fc4343e60f4031897a1c4d5fdafb1975c49478424c874664ed7166c327f` | 要补P0 POST/状态流转、P1生命周期、P2只读范围 |
| 规划R2 | `phase0/logs/dispatch-2026-11-27T07-06-12` / `bed87ad6b96ec246cbff8357cfda69cb65ae9ac3dab6e51a2ced24c461af84e6` | 允许P0单HTML、P1独立开发、P2只读；发布未通过。reply中的“生产浏览器复现/按提供dev证据”不据实采用 |
| P0验收R1b | `phase0/logs/dispatch-2026-11-27T07-32-34` / `3757e9ee8a07a0d3ab10c026910bb91244716734c819139234bfc7abb1ac3970` | 修复方向PASS，完整源码/原始证据BLOCKED；误带Er+F旧六查，已排除 |
| P0挂起+P1会商 | `phase0/logs/dispatch-2026-11-27T07-38-26` / `cf2eeb58f5e794002b9d81f8c15d9099d7c1a7c0959e93878f9024fd32d68cde` | 同意P0 HOLD；ACL原则通过；否决3年Cookie |
| P1规划R4 | `phase0/logs/dispatch-2026-11-27T07-43-10` / `3267b1cea3513ecb77a2a843bb3bd534d5ea88542136e607b84c217df3157f09` | 30天方向有条件PASS；要求统一isValid、明确Date边界、证明token/Cookie实际30天及完整测试 |
| P1实施复核R1 | `phase0/logs/dispatch-2026-11-27T08-29-36` / `a5a7bf48e8c7234de295f348a53f3d76c458bec3e736c6ca4e17b3326dce19c0` | REWORK；已补完整R2源码/测试包，测试尚未运行 |
| P2算法复核 | `phase0/logs/dispatch-2026-11-27T08-34-47` / `458aa2031db38a44f01bb581e47cb72037827a9f81a984b7bde13d9a0f4345d2` | PASS_WITH_CONSTRAINTS，冲突/排除/差额方向等已落实 |
| P2正式验收 | `phase0/logs/dispatch-2026-11-27T09-01-50` / `da60b664b4ec669449e44e0e3e0da96f019a6ad15ffe436e30750180e702a8a1` | PASS，只读比对成果关闭；不授权同步/修复 |

**续派入口：** 使用 `phase0/logs/dispatch-2026-11-27T07-43-10/result.json` 的 `--session-result`，不要使用共享 `gpt-reviewer-session.json`（它未被本任务覆盖）。如上下文/草稿异常按L-018，禁止盲发或重发。

## 4. Git与工作区精确定位

| 工作流 | 仓库/分支/worktree | 基线与当前状态 |
|---|---|---|
| P0 UI | `D:/YotinGarden/.worktrees/bms-zero-change-audit-ui`，branch=`task/bms-zero-change-audit-hotfix` | HEAD=`98c71c017acde67eaafbc5f61d8607ecdb610d19`，工作区干净；未推送 |
| P0 dev后端 | `D:/YotinGarden/.worktrees/bms-prod-28611b52-service` | detached生产基线`28611b52d4f7dc5290c9a1692a88a076f468fead`，用于project.jar测试，无源码修改 |
| P1 ACL | `D:/YotinGarden/.worktrees/bms-multi-device-login-acl`，branch=`task/bms-multi-device-login` | 基线`07fa35463d478716c51fd5a291c82a39aaaa96fd`；5个tracked文件（含POM）修改，2个测试文件untracked；未提交 |
| P1 UI | `D:/YotinGarden/.worktrees/bms-multi-device-login-ui`，branch=`task/bms-multi-device-login-ui` | 基线=P0 `98c71c017acde67eaafbc5f61d8607ecdb610d19`以防后续UI发布覆盖P0；2文件修改；未提交 |
| 原业务仓 | `D:/YotinGarden/bms-service`、`bms-document`等 | 他人WIP/stash勿动勿提交；本任务不碰 |

未提交P1 diff已另存：
- `evidence/task1-acl-uncommitted.diff`
- `evidence/task1-ui-uncommitted.diff`
新增测试源码只在P1 ACL worktree `acl-server/src/test/`；读取实际文件，不只读diff。

## 5. 关键证据索引

- P0生产时间线/运行jar绑定：`evidence/task3-production-timeline.txt`
- P0基线浏览器：`evidence/task3-ui-baseline-zero.json`、`task3-ui-baseline-controls.json`
- P0修复浏览器：`evidence/task3-ui-fixed-results.json`
- P0 dev动态：`evidence/task3-dev-regression.log`
- P0构建：`evidence/task3-ui-package.log`（BUILD SUCCESS）
- P0 ST-01：`evidence/st01-task3-ui.json`
- P0完整diff：`evidence/task3-ui-hotfix.diff`
- P0验收包：`evidence/task3-review-pack.zip`，SHA256=`0bd1fecdcd6e0157793230728dca325244ec120f29d6feb5b524599980c1387e`；MANIFEST已逐项校验，但附件上传未成功、审查方未读取。
- P1生产库预检：`evidence/task1-db-preflight.txt`
- P1 BMS Cookie预检：`evidence/task1-bms-cookie-preflight.md`
- P2脚本：`runtime/fetch_bms_sku_prices.py`、`fetch_wechat_product_prices.py`、`fetch_jst_sku_prices.py`、`compare_three_way_prices.py`

原始价格数据含业务商品信息，**不得未经用户批准提交到公共GitHub或作为ChatGPT附件外发**。当前仅在AIEO本机任务夹和受控生产服务器临时目录。

## 6. 异常与已做处置（事实）

- ego-browser/ego-profile缺失，agent-kit pull被旧代理6822阻断；按L-014/L-018诊断后使用既有Standard派单链，未手工反复猜端口。
- P0附件：一次原会话Composer未知草稿、一次新会话附件chip未验证，均发送前STOP，无消息/附件发出；改为文本审查后保留证据BLOCKED，不伪称上传成功。
- P0 dev首次测试脚本误把列表既有code=0当失败；修正后从2170续跑，最终PASS。首次Maven在AIEO无POM目录误执行，改`-f`后通过。
- P1 Maven依赖：离线日志明确缺spring-test等；私有旧仓库/全局nexus mirror超时。最新任务settings将mirror id设为`nexus`以覆盖全局旧地址，但**尚未重跑**；下一模型不得直接假定已解决。
- JST限流：不从头重打；请求日志标success，断点续跑已完成，保留previous_errors供审计。
- 本任务启动的7个dev JVM和本地fixture server均已停止；没有已知仍在运行的本任务后台抓取/派单任务。

## 7. 下一步（必须按序，先讨论再操作）

### P0（保持HOLD）

1. 不再修改P0 HTML。
2. 等用户明确批准：推送`task/bms-zero-change-audit-hotfix`及可公开的脱敏验收证据；未批准则继续HOLD。
3. 解除后用完整commit+原始包请独立审查；PASS后仍须用户另行批准master合并和生产发布。生产5610实际审核由用户/业务方决定，执行侧不得擅自POST。

### P1（未提交候选，先复核再测试）

1. 先把当前未提交diff和测试矩阵摘要交ChatGPT复核，尤其确认`isValid(Date now)`固定时间边界、UserController两条30天签发、BMS Cookie属性不变、测试中无重复登录漏清理。
2. 再处理Maven隔离settings并运行test-compile/真实dev集成测试；失败如实登记，不以编译代替动态结果。
3. 用两个独立浏览器上下文做BMS账号A/B登录、业务接口、A退出B仍有效、旧A失效；另证企微mock/OAuth Cookie路径、同名Cookie、并发、menu/config、NULL/过期/吊销。
4. 全部通过后各自独立commit+ST-01+独立验收。不得与P0混commit，不自行push/release。

### P2（已关闭）

正式比对和业务工作簿已完成，S4独立验收PASS（dispatch-2026-11-27T09-01-50，reply SHA256=`da60b664b4ec669449e44e0e3e0da96f019a6ad15ffe436e30750180e702a8a1`）。交付=`deliverables/BMS三方商品价格差异首查_20261127.md`及同名`.xlsx`。候选1541、2026+可比较157（差异7/一致150）、排除1384、待处理758、缺编码70；独立回链和工作簿QA全过。差异不等于错误，后续逐条业务核实；不得据此同步或写价。历史JST全集限制保留，无需为本次只读成果返工。

## 8. 禁止事项与安全边界

- 不发布、不合并master/main、不推送业务分支、不删/改生产数据，除非用户本人逐项明确批准。
- DEV_DB_PASSWORD等秘密只经环境变量；不得写入脚本/Git。不得回显服务器env、token、Cookie、私钥。历史教训是多行env曾泄露，后续只读键名或在进程内使用。
- 现有JST `ApiUtil.callApi()`会写jst_data、token续期会写jst_token，小店同步会写快照/配置；P2只能使用本包独立只读传输。
- 不物理DELETE；dev测试token仅用既有逻辑删除logout/cleanup。
- 不碰他人WIP；部署必须从干净worktree/commit构建。
- 原始业务数据不入公共仓库、不外发，除非用户明确批准范围。

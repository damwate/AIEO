# S2 P0 独立验收包：0元变更单审核入口

- 被测 commit：`98c71c017acde67eaafbc5f61d8607ecdb610d19`
- 开发前基线/parent：`1a0742d6caa1471473dd8c917543df43e282f1b5`
- 分支：`task/bms-zero-change-audit-hotfix`（本地，未推送、未合并、未发布）
- 范围：仅 `src/main/resources/static/views/project/finance/finance_project_other_detail3.html`，+13/−12。
- 修改：将 `#divBtnOper` 从 `#receiveCard` 内移到同一 Layui 表单内的卡片外；0元时仍隐藏收款卡，但审核/驳回不再被连带隐藏；99/-10 的既有隐藏逻辑不变；无后端/权限/状态机改动。

## 绑定与构建

- ST-01：`st01-task3-ui.json`，PASS（1 commit、parent=基线、target=HEAD）。
- 完整 diff：`task3-ui-hotfix.diff`，SHA256=`a274d6c03429a9acdf1ed5bc11ca046e0fc8ea1bc8a574d846246e984bd8afe7`。
- 构建：Windows，命令 `mvn -f <clean-worktree>/pom.xml -DskipTests package`，`task3-ui-package.log` 含 BUILD SUCCESS（2026-11-27T15:22:12+08:00）。

## 浏览器组件证据（真实HTML/JS + 本地Layui，fixture拦截，无生产请求）

- 基线0元缺陷：`task3-ui-baseline-zero.json`——ready=true/errors=[]，同意/驳回不可见，recordType=202/totalAmount=0已填。
- 基线对照：`task3-ui-baseline-controls.json`。
- 修复后：`task3-ui-fixed-results.json`——0元待PM按钮恢复；非零/负数保持；99/-10保持隐藏；五场景errors=[]。
- 点击0元同意构造 `POST /approval/flow/5610/pmAudit`，recordType=202/totalAmount=0；点击驳回构造 `/approval/flow/5610/reject`。均为本地fixture，不是生产审核证据。

## dev真实后端动态证据

`task3-dev-regression.log`：使用修复后的 bms.jar + 从生产service `28611b52d4f7dc5290c9a1692a88a076f468fead` 干净构建的 project.jar，dev MySQL，真实BMS登录与HTTP请求。

1. 专用0元变更单2170 / flow5198：创建后status=12、amount=0；审核前收支记录ID集合已记录。
2. `POST /approval/flow/5198/pmAudit` 返回OK/true；flow 12→99、amount=0、payAmount=0；审核前后收支记录ID完全不变。
3. 重复pmAudit返回 `BAD_REQUEST: 流程已完成,无法操作.`，状态仍99，收支记录不变。
4. 另一专用0元变更单2171 / flow5199：reject返回OK/true，状态12→-10。
5. 匿名POST已审核flow5198：HTTP200 + 既有业务码 `FORBIDDEN`，状态仍99（HTTP200不冒充认证通过）。
6. 初次脚本将列表既有`code=0`误判为失败，已修正并从已创建2170续跑；最终日志为全量通过结果，无生产写操作。

## 明确未做

- 未推送业务commit；未合并master；未部署生产；未对生产5610执行审核/驳回。
- 生产5610真实状态验证须用户批准发布后由业务操作；本次不以此冒充已发布完成。
- 本包只申请S2 P0代码与dev证据独立验收，不包含P1/P2验收。

请按六查逐项给出 PASS / REJECT / BLOCKED；如REJECT请指出具体文件/行与最小修复。

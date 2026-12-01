# P1 两个仓库的 diff 基线与相互关系（R2复核第⑥项）

## 各自实际基线（完整SHA）

| 工作流 | 仓库/分支/worktree | diff基线(HEAD) | 未提交改动 |
|---|---|---|---|
| P1 ACL | `D:/YotinGarden/.worktrees/bms-multi-device-login-acl`，分支`task/bms-multi-device-login` | `07fa35463d478716c51fd5a291c82a39aaaa96fd` | 5 tracked文件+45/−50（pom+4 Java）；2个测试文件untracked（不入diff，包内直接提供全文） |
| P1 UI | `D:/YotinGarden/.worktrees/bms-multi-device-login-ui`，分支`task/bms-multi-device-login-ui` | `98c71c017acde67eaafbc5f61d8607ecdb610d19` | 2文件+5/−3（FrameCookieUtils、MobileOAuthController） |

## 98c71c01 与 1a0742d6 的关系

`git log`证实：`98c71c017acde67eaafbc5f61d8607ecdb610d19` = P0热修commit（"fix(bms): 0元变更单保留PM审核操作入口"），其parent即生产基线`1a0742d6caa1471473dd8c917543df43e282f1b5`。P1-UI分支从P0 commit之上开切（交接包明确：防止后续UI发布覆盖P0）。

## R2包内 task1-bms-cookie-preflight.md 写 1a0742d6 的原因

该文档是**生产行为预检**（生产服务器上运行的UI jar为`1a0742d6`构建，检查生产Cookie实际属性/有效期），描述的是生产现状，不是P1 UI diff的基线。两处SHA各自正确，但R2材料未写明关系，造成"基线不一致"表象。本文件即为澄清：**UI diff基线=98c71c01；1a0742d6仅出现在生产预检语境**。

## diff 纯净性核验

- `git diff --stat`（UI worktree）：仅`FrameCookieUtils.java`(+3/−1)与`MobileOAuthController.java`(+2/−2)，无P0 HTML、无他人WIP混入。
- `git diff --stat`（ACL worktree）：pom.xml(+5，测试依赖spring-test等)、UserController(+22/−22)、UserToken(+8)、AuthInterceptor(+2/−7)、UserServiceImpl(+13/−19)。
- UI diff基线`98c71c01`内已包含P0的`finance_project_other_detail3.html`修改（该文件在P1未再改动，不在P1 diff中）。

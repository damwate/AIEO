# FrameCookieUtils.addCookie 全仓调用点审计（R2复核P1-6）

对象仓：`D:/YotinGarden/.worktrees/bms-multi-device-login-ui`（分支`task/bms-multi-device-login-ui`，基线`98c71c017acde67eaafbc5f61d8607ecdb610d19`）。
方法：`grep -rn "addCookie|editCookie" src --include=*.java`（含test目录，test目录0命中）。

## 4参通用重载 addCookie(response, name, value, domain) 的调用点

| 调用位置 | 状态 | Cookie名 | 业务用途 | 修改前寿命 | 修改后寿命 |
|---|---|---|---|---|---|
| FrameController.java:133（`/passport/login`账密登录成功分支） | 活跃 | `config.getCookieKey()`=`com.ecog.bms.user` | **PC账密登录主登录Cookie** | 36000秒(10h) | 2592000秒(30d)，**本任务有意修改** |
| FrameCookieUtils.editCookie()（内部转调4参重载） | 全仓无外部调用者 | — | — | 36000秒 | 2592000秒（无实际影响） |
| FrameController.java:114 | 注释掉的旧代码 | — | — | — | 不生效 |

## 8参显式重载 addCookie(response, name, value, domain, httpOnly, maxAge, path, secure) 的调用点

| 调用位置 | Cookie名 | 业务用途 | maxAge取值 | 是否被本任务修改 |
|---|---|---|---|---|
| MobileOAuthController.java:124（OAuth回调写Cookie） | `config.getCookieKey()`=`com.ecog.bms.user` | 移动端OAuth主登录Cookie | 显式`FrameCookieUtils.LOGIN_COOKIE_MAX_AGE_SECONDS`=2592000 | 是（原36000，改为30天常量，方向经R1/R2确认） |
| MobileOAuthController.java:125 | `config.getPasswordCookieKey()`=`com.ecog.bms.user.pwd` | 记住密码辅助Cookie | 显式`3600*24*365*10`（10年） | 否，原样 |
| MobileOAuthController.java:203 | 同:124 | 同:124（第二OAuth路径） | 显式2592000 | 是 |
| MobileOAuthController.java:204 | 同:125 | 同:125 | 显式10年 | 否 |

## 其他相关方法（未修改）

- `addLongCookie`（默认10年）：仅`getPasswordCookieKey`类用途，未改。
- `delCookie`/`delShadowCookies`：maxAge=0删除语义，未改。
- `getCookie`/`getCookieValue`/`getCookies`：读取，无寿命语义。

## 结论

4参通用重载的全部活跃调用只有PC账密登录一处，写入的就是主登录Cookie `com.ecog.bms.user`；`editCookie`无外部调用者；记住密码Cookie走独立显式10年路径未被波及；不存在被无意延长到30天的非登录Cookie。故按审查方给定的选项A（证明所有调用均属主登录Cookie）保留现实现，并以本表为证。

# P1 BMS Cookie 链只读预检

基线：`bms-ui 1a0742d6caa1471473dd8c917543df43e282f1b5`（相关文件与当前master相同；P0热修不影响这些文件）。

## 已具备的多token兼容

- `interceptor/LoginInterceptor.java:44-91`：读取同名Cookie列表，逐个解析并调用ACL `/user/getByToken`；任一有效且userId匹配即放行，全部失败才FORBIDDEN。不是只取第一个。
- `utils/FrameCookieUtils.java:140-161`：已有 `getCookies()` 同名Cookie枚举。
- ACL `getByToken` 已验证token存在、逻辑删除和expire_time；生产当前无NULL expire记录。

## 当前Cookie寿命

- 账密登录 `controller/FrameController.java:123-140`：主登录Cookie经 `FrameCookieUtils.addCookie(...)` 写入。
- `FrameCookieUtils.java:93-95`：该主Cookie固定 `maxAge=36000` 秒=10小时。
- 企微OAuth `controller/MobileOAuthController.java:104-124` 与 `:179-203`：两条路径都显式 `maxAge=36000`、Path=/、Secure=true。
- ACL两端登录token当前 `expireTimeSpan=100000000` 秒（约3.17年），与BMS主Cookie 10小时不一致。

## 退出路径

- `FrameController.java:250-283`：先读取当前Cookie token，再删除Cookie并调用 `aclService.logout(accessToken)`；ACL服务端按单token主键吊销。
- 现有限制：UI `getCookie()`取首个同名Cookie用于退出，和拦截器的逐个校验不同；同时logout异常被记录后仍返回成功。这是既有问题，修复时需避免误吊销另一会话，不得靠user+app批删规避。

## 对P1方案的影响

1. 只删除ACL两处批删可解除互踢，但10小时Cookie不满足“长期保持登录”的完整目标。
2. P1需单独复审并实施BMS账密+企微Cookie寿命与token TTL对齐；此改动不得混入P0审核热修。
3. 验收必须用两个独立浏览器上下文走BMS真实登录和业务接口，再验证A退出不影响B；不能拿ACL-UI结果替代。
4. Cookie到期/Token到期/吊销应进入同一重新登录路径；不做历史token删除。

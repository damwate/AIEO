# P1 实施复核 R1 修订说明（R2 输入）

审查现场：`phase0/logs/dispatch-2026-11-27T08-29-36/reply.txt`，SHA256=`a5a7bf48e8c7234de295f348a53f3d76c458bec3e736c6ca4e17b3326dce19c0`。R1=REWORK，尚未运行P1测试、未提交、未推送。本目录用于提供R2所需的完整代码与测试材料，不把方案审查当源码验收。

## 逐项修订

### P1-1 有效期与吊销闭环

- `UserToken.java:57` 只承担纯时间规则：`expireTime!=null && now!=null && expireTime.after(now)`；恰到期无效。
- `UserTokenServiceImpl.java:26-30` 每次按token主键查询；MyBatis逻辑删除后记录不再返回。不存在/已吊销/已过期由调用方共同拒绝。
- `UserController.java:253`、`AuthInterceptor.java:71`、menu `:317`、config `:347` 均调用同一个`isValid(Date now)`，无Redis/JWT本地认证旁路；内部服务`X-Internal-Token`通道保持原样。
- `UserController.java:664-675` logout接收当前accessToken；`UserTokenServiceImpl.java:50-54`仅`wrapper.eq("id",id)`逻辑删除，不触碰user_id/app_id批删；重复logout幂等。

### P1-2 双登录真实持久化

`MultiDeviceLoginIntegrationTest`已修订为：

- 第一次登录前读取该用户+app的活动token基线集合；账号/企微均如此，避免把首个新token误算入基线。
- 两次登录后从dev数据库重新查询，断言：token不同、32位、user_id/app_id归属正确、两条均有效、活动集合=`原基线+恰好两个新token`。
- A logout后A在getByToken/menu/config/AuthInterceptor全部无效，B仍有效，活动集合=`基线+B`；重复logout不影响B；B退出后恢复基线。
- 每次登录仅调用一次Controller并登记返回token，无双重调用漏清理；`@After`按本任务token ID逻辑清理。

### P1-3 并发事务

- 测试类及测试方法均无外层`@Transactional`。
- 两个独立线程由CountDownLatch同步启动；各自经Spring事务代理独立连接/提交，主线程等待两个Future完成后才查询数据库。
- 两线程返回后立即登记token；最终断言不同、归属正确、同时有效、活动集合恰好新增两条；无外层统一回滚假阳性。

### P1-4 NULL边界

生产字段只读核验：`expire_time datetime NOT NULL`。因此：
- `UserTokenTest`用固定Date覆盖NULL、到期前、恰到期、到期后和now=NULL。
- 集成测试不再强写NULL，仅覆盖真实库可存在的有效/过期/吊销状态。

### P1-5 生成与保存失败

- 账号和企微Controller真实签发路径均验证30天；UUID.randomUUID安全随机32位，生产id=char(32)。
- 活动集合断言防止一次登录生成额外记录或覆盖旧记录。
- 新增 `persistenceFailureNeverReturnsAnUnusableToken`：利用生产兼容的app_id=char(6)约束，在dev对超长测试app_id验证保存失败时无可用login token返回；若意外落库，测试失败并按ID清理。
- 生产SHOW INDEX只有PRIMARY(id)，无user+app或其他额外唯一索引；EXPLAIN样本回查走PRIMARY。

### P1-6 Cookie实际行为

- BMS `FrameCookieUtils.java:18/96`与`MobileOAuthController.java:124/203`均为2592000秒（Max-Age单位=秒）；Path、Domain、HttpOnly、Secure、SameSite原样保留。
- 实际浏览器A/B、Cookie属性和OAuth回调测试尚未执行，R2通过后才运行；不会把代码常量当作浏览器实测。
- 同名Cookie逐个校验及userId/token一致性为必测项；无效身份不得因另一cookie有效而混用。

## 完整材料清单

本目录包含当前ACL/UI完整源码、tracked diff、全部测试源码、POM、隔离Maven settings、测试执行器及生产只读预检。任何“测试通过”只能由后续真实输出产生，本包当前全部测试状态=NOT_RUN。

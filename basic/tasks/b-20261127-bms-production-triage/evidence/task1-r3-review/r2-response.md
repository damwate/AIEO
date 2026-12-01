# P1 实施复核 R2 修订说明（R3 输入）

审查现场：`phase0/logs/dispatch-2026-11-28T02-50-56/reply.txt`，SHA256=`09032b433a05fc7d74c72e1b1558152498c3e783c1b4f781b786f904bf36f7b9`。R2=REWORK，附件zip经SHA256+MANIFEST 19/19验证后被实际审读。本轮修订只收敛R2列出的六项，未扩大范围；ACL业务代码未再改动（R2裁定"不建议再大改ACL业务代码"，仅测试文件修订）。测试仍未运行、代码未提交未推送；test-compile已于R3准备期间执行通过（BUILD SUCCESS，见task1-r3-testcompile.log），仅编译、未执行任何测试。

## 逐项修订

### R3-1 账号登录30天断言时间顺序 + DATETIME秒级容差（MultiDeviceLoginIntegrationTest.java）

- `accountTokensCoexistAndLogoutOnlyRevokesCurrentToken`：`beforeA=System.currentTimeMillis()`移到`loginAccount()`调用之前（token过期时间在登录内部签发，签发时刻∈[beforeA,afterA]）。
- `assertThirtyDays`两侧各加1秒容差：`actual >= start+30d-1000ms && actual <= end+30d+1000ms`。依据=`task1-dev-sqlmode-preflight.txt` SHOW COLUMNS：`expire_time datetime`（秒级精度，无小数秒），MySQL写入时对毫秒舍入。企微OAuth用例边界顺序本已正确，同一容差生效。

### R3-2 并发测试清理竞态（同文件`concurrentQywxLoginsKeepTwoDistinctValidTokens`）

- finally改为：`start.countDown()` → `executor.shutdown()` → `awaitTermination(60s)`；未终止则`shutdownNow()`+再`awaitTermination(30s)`（仍未终止断言失败）；InterruptedException路径`shutdownNow()`+恢复中断位。
- 工作线程全部终止后，再按"该用户新增且不在基线集合"口径兜底登记token（含未通过Future返回的已提交插入），@After按登记ID逻辑删除；基线token一律不动。

### R3-3 保存失败测试重写（`persistenceFailureNeverReturnsAnUnusableToken`）

- 前提断言：测试内`SELECT @@sql_mode`（新注入DataSource查询）必须含`STRICT_TRANS_TABLES`，静态证据=`task1-dev-sqlmode-preflight.txt`（2026-11-28只读实测：`ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION`）。严格模式下超长app_id(char(6))必然1406失败，无截断落库路径。
- 异常断言具体化：不再捕获任意RuntimeException。新助手`isMysqlDataTooLong`沿cause链查找`java.sql.SQLException`且`getErrorCode()==1406`（MySQL ER_DATA_TOO_LONG），命中方接受为预期持久化拒绝；其余运行时异常一律原样上抛（不把业务异常/参数异常/数据源异常冒充数据库失败）。该断言同时兼容Spring DataAccessException包装与MyBatis PersistenceException包装两种翻译路径，只认MySQL 1406根因。
- `result`必须为null且必须实际发生1406（`assertNotNull(rejected)`）。
- 清理兜底三口径：超长原值app_id、char(6)截断值app_id、该用户全部新增token（排除基线）；先登记进清理集合再断言"不遗留"，即使意外落库也能取得ID并在@After清理。断言`超长/截断两口径查询为空`+`该用户活动集合==基线`。

### R3-4 FrameCookieUtils.addCookie 全仓调用点审计（evidence-cookie-audit.md）

- 全仓grep结论：4参通用重载（默认寿命36000→2592000）的活跃调用仅`FrameController:133`=PC账密登录主登录Cookie（`com.ecog.bms.user`，yml cookie-key）；`editCookie`内部虽走该重载但全仓无外部调用者；`FrameController:114`为注释掉的旧代码。8参显式调用=`MobileOAuthController:124/203`（主Cookie，显式LOGIN_COOKIE_MAX_AGE_SECONDS=2592000）与`:125/204`（记住密码Cookie，显式10年，未改）。`addLongCookie`未改。无任何非登录Cookie受影响，故保持现实现+审计表为证（审查方给定选项A）。

### R3-5 逻辑删除配置证据（evidence-logic-delete.md + acl-BaseEntity.java + acl-application.yml）

- `BaseEntity`：`@TableLogic private Boolean isDeleted`（MP 2.x注解），`UserToken extends BaseEntity<UserToken>`。
- `application.yml`全局：`logic-delete-value: 1`、`logic-not-delete-value: 0`、`sql-injector: com.baomidou.mybatisplus.mapper.LogicSqlInjector`。
- dev库`user_token.is_deleted tinyint`列存在（SHOW COLUMNS实测）。闭环：`deleteByToken`=`this.delete(wrapper)`被LogicSqlInjector改写为`UPDATE ... SET is_deleted=1`；`getById`=`selectOne`走逻辑删除过滤，吊销记录不再返回；集成测试`logout后assertNull(getById)`为运行时证明（R3通过后执行）。

### R3-6 基线不一致说明（evidence-baselines.md）

- UI diff实际基线=`98c71c017acde67eaafbc5f61d8607ecdb610d19`（分支`task/bms-multi-device-login-ui` HEAD，即P0热修commit，其parent=`1a0742d6caa1471473dd8c917543df43e282f1b5`生产基线）。R2包内`task1-bms-cookie-preflight.md`写`1a0742d6`是在描述**生产行为预检**对象（生产正在运行该版本），不是UI diff基线——两者均正确但未说明关系，本轮补`evidence-baselines.md`讲清。UI未提交diff仅2文件+5/−3，经git diff --stat核实未混入P0 HTML或他人变更。
- ACL diff实际基线=`07fa35463d478716c51fd5a291c82a39aaaa96fd`（分支`task/bms-multi-device-login` HEAD），5 tracked文件+45/−50，2个测试文件untracked。

## 附加如实登记：test-compile暴露并修复的两处既有类型错误

R2包内测试从未编译过（依赖阻断）。本轮test-compile（BUILD SUCCESS前）暴露：①`qywxOAuthLogin`返回`HttpResult<UserLoginDTO>`被直接当DTO用（未拆包取getData）；②`UserTokenService`接口无`selectList`（测试改用`UserTokenDao.selectList`，接口未改）；③checked异常（`SystemException`/`UnsupportedEncodingException`）未声明，相关方法补`throws Exception`。均为测试代码修复，业务代码零改动。

## 测试状态

全部测试仍为NOT_RUN。`task1-r3-testcompile.log`为唯一新增执行证据（仅test-compile）。ACL业务源码5文件与R2包逐字节一致（仅测试文件与新增证据变化）。

# 逻辑删除闭环证据（R2复核P1-1第5项）

问题：`UserTokenServiceImpl.getById()`用`selectOne(wrapper)`，其对逻辑删除记录的过滤依赖实体与全局配置；R2材料缺BaseEntity与MyBatis-Plus配置，无法独立确认"deleteByToken之后getById查不到吊销记录"。

## 证据链

1. **实体层** `acl-BaseEntity.java`（本包提供全文）：MP 2.x `com.baomidou.mybatisplus.annotations.TableLogic`，字段`@TableLogic private Boolean isDeleted`；`UserToken extends BaseEntity<UserToken>`（acl-UserToken.java:10）→ UserToken继承该逻辑删除字段。

2. **全局配置** `acl-application.yml`（本包提供全文，无敏感项）：
```yaml
mybatis-plus:
  global-config:
    logic-delete-value: 1
    logic-not-delete-value: 0
    sql-injector: com.baomidou.mybatisplus.mapper.LogicSqlInjector
```

3. **数据库层**（`task1-dev-sqlmode-preflight.txt` SHOW COLUMNS实测）：`user_token.is_deleted tinyint NULL`，列存在且与字段映射（db-column-underline驼峰转换）。

4. **删除路径**：`UserTokenServiceImpl.deleteByToken`=`this.delete(wrapper.eq("id",id))`——MP 2.x在注册LogicSqlInjector且实体带@TableLogic时，delete语句被改写为`UPDATE user_token SET is_deleted=1 WHERE id=? AND is_deleted=0`（逻辑删除，非物理DELETE，符合任务边界）。

5. **查询路径**：`getById`=`selectOne(wrapper)`→LogicSqlInjector注册的查询变体自动追加`AND is_deleted=0`→吊销记录不再返回。

6. **运行时证明（R3通过后随集成测试执行）**：`accountTokensCoexistAndLogoutOnlyRevokesCurrentToken`中`logout(tokenA)`后即`assertNull(userTokenService.getById(tokenA))`（现行测试第~111行），且`assertInvalidEverywhere(tokenA)`验证getUserByToken/menu/config/AuthInterceptor全部拒绝——即吊销后存在性检查与有效期检查共同拒绝，无Redis/JWT旁路。

## 保守口径

若审查方认为静态配置证据仍不充分，集成测试的第6条断言（真实dev库logout→getById为null）即为运行时证明；该测试在R3 PASS后第一批执行。

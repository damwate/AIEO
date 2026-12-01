package com.ecog.acl.mvc;

import cn.hutool.core.util.StrUtil;
import com.ecog.acl.application.config.AclAuthProperties;
import com.ecog.acl.entity.User;
import com.ecog.acl.entity.UserToken;
import com.ecog.acl.service.UserService;
import com.ecog.acl.service.UserTokenService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.PrintWriter;
import java.util.Date;

/**
 * 用户管理接口统一认证/授权拦截（DEF-003 修复）。
 *
 * 保护路径（SpringMvcConfiguration 注册）：/user/get、/user/list、/user/add、/user/modify、
 * /user/delete、/user/setAdmin、/user/modifypassword。
 *
 * 合法身份二选一，按序判定：
 * 1. 内部服务凭证：请求头 X-Internal-Token 等于配置 acl.auth.internal-token（BMS/acl-ui 的
 *    Feign 客户端自动附带；调用方已完成各自用户认证）。配置为空时该通道关闭。
 * 2. 用户 accessToken：查询参数 accessToken 或请求头 X-Access-Token，须在 user_token 中
 *    存在且未过期。/user/get、/user/list 与管理类写接口（add/modify/delete/setAdmin）
 *    额外要求管理员角色（响应含密码哈希/userKey，仅限管理端读取）；/user/modifypassword
 *    仅要求有效登录态（服务层强制校验原密码，即目标账号本人授权）。
 *
 * 任何校验失败或依赖异常一律拒绝：fail-closed。
 *
 * @author ai-test-runner
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

    private static final Logger logger = LoggerFactory.getLogger(AuthInterceptor.class);

    public static final String INTERNAL_TOKEN_HEADER = "X-Internal-Token";
    public static final String ACCESS_TOKEN_HEADER = "X-Access-Token";

    private static final String UNAUTHORIZED_JSON =
            "{\"code\":\"UNAUTHORIZED\",\"msg\":\"未登录或accessToken无效\",\"data\":null}";
    private static final String FORBIDDEN_JSON =
            "{\"code\":\"FORBIDDEN\",\"msg\":\"需要管理员权限\",\"data\":null}";

    @Autowired
    private AclAuthProperties authProperties;

    @Autowired
    private UserTokenService userTokenService;

    @Autowired
    private UserService userService;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        try {
            if (isTrustedInternalCall(request)) {
                return true;
            }
            String accessToken = resolveAccessToken(request);
            if (StrUtil.isBlank(accessToken)) {
                return reject(response, UNAUTHORIZED_JSON);
            }
            UserToken userToken = userTokenService.getById(accessToken);
            if (userToken == null || !userToken.isValid(new Date())) {
                return reject(response, UNAUTHORIZED_JSON);
            }
            User user = userService.selectById(userToken.getUserId());
            if (user == null) {
                return reject(response, UNAUTHORIZED_JSON);
            }
            if (isAdmin(user) || isModifyPassword(request)) {
                return true;
            }
            logger.warn("已认证用户[{}]无管理员权限访问{}，拒绝", user.getId(), request.getRequestURI());
            return reject(response, FORBIDDEN_JSON);
        } catch (Exception ex) {
            logger.error("ACL认证拦截器异常，按未认证处理", ex);
            return reject(response, UNAUTHORIZED_JSON);
        }
    }

    private boolean isTrustedInternalCall(HttpServletRequest request) {
        String configured = authProperties == null ? null : authProperties.getInternalToken();
        if (StrUtil.isBlank(configured)) {
            return false;
        }
        return configured.equals(request.getHeader(INTERNAL_TOKEN_HEADER));
    }

    private String resolveAccessToken(HttpServletRequest request) {
        String accessToken = request.getParameter("accessToken");
        if (StrUtil.isBlank(accessToken)) {
            accessToken = request.getHeader(ACCESS_TOKEN_HEADER);
        }
        return accessToken;
    }

    private boolean isAdmin(User user) {
        return Boolean.TRUE.equals(user.getAdmin());
    }

    private boolean isModifyPassword(HttpServletRequest request) {
        return request.getRequestURI().endsWith("/user/modifypassword");
    }

    private boolean reject(HttpServletResponse response, String json) {
        PrintWriter writer = null;
        try {
            response.setCharacterEncoding("utf-8");
            response.setContentType("application/json;charset=utf-8");
            writer = response.getWriter();
            writer.write(json);
            writer.flush();
        } catch (Exception ex) {
            logger.error("ACL认证拦截器写响应失败", ex);
        } finally {
            if (writer != null) {
                writer.close();
            }
        }
        return false;
    }
}

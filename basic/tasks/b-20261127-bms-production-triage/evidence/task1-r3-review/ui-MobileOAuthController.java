package com.ecog.web.bms.controller;

import cn.hutool.core.util.StrUtil;
import cn.hutool.json.JSONObject;
import cn.hutool.json.JSONUtil;
import com.ecog.web.bms.application.properties.ApplicationProperties;
import com.ecog.web.bms.common.controller.HttpResult;
import com.ecog.web.bms.service.AclService;
import com.ecog.web.bms.service.dto.UserLoginDTO;
import com.ecog.web.bms.utils.FrameCookieUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;

import javax.servlet.http.Cookie;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.PrintWriter;
import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

/**
 * 移动端企微OAuth免登录控制器
 *
 * @author ecog
 */
@Controller
public class MobileOAuthController {

    private static final Logger logger = LoggerFactory.getLogger(MobileOAuthController.class);

    @Autowired
    private ApplicationProperties config;

    @Autowired
    private AclService aclService;

    /**
     * 检查移动端登录状态
     * 解决移动端document.cookie读不到Cookie的问题，通过后端读取确认
     */
    @GetMapping("/mobile/checkLogin")
    @ResponseBody
    public Map<String, Object> checkLogin(HttpServletRequest request) {
        Map<String, Object> result = new HashMap<>();
        Cookie cookie = FrameCookieUtils.getCookie(request, config.getCookieKey());
        result.put("loggedIn", cookie != null);
        // logger.info("[OAuth] /mobile/checkLogin, loggedIn={}", cookie != null);
        return result;
    }

    /**
     * 企微OAuth统一回调入口
     * 处理企微静默授权后的回调，完成自动登录并跳转到目标页面
     *
     * @param code   企微OAuth授权码
     * @param state  目标页面路径（企微菜单配置时传入）
     * @param request
     * @param response
     * @throws IOException
     */
    @GetMapping("/mobile/oauth")
    public void oauthCallback(@RequestParam(required = false) String code,
                              @RequestParam(required = false) String state,
                              HttpServletRequest request,
                              HttpServletResponse response) throws IOException {
        String targetPath = StrUtil.isNotBlank(state) ? state : "/m/oa/flow_pending_list.html";
        String redirectUrl = getFullDomain() + targetPath;
        // logger.info("[OAuth] 收到请求, code={}, state={}, targetPath={}, redirectUrl={}", code, state, targetPath, redirectUrl);

        try {
            // 1. 没有code时：已登录则直接跳转，未登录则跳企微OAuth授权页
            if (StrUtil.isBlank(code)) {
                Cookie cookie = FrameCookieUtils.getCookie(request, config.getCookieKey());
                if (cookie != null) {
                    // logger.info("[OAuth] Cookie已存在, name={}, value前缀={}, 直接跳转: {}", cookie.getName(), StrUtil.sub(cookie.getValue(), 0, 20), redirectUrl);
                    response.sendRedirect(redirectUrl);
                    return;
                }
                // logger.info("[OAuth] Cookie不存在, cookieKey={}", config.getCookieKey());
                String corpId = getCorpId();
                // logger.info("[OAuth] 无code, corpId={}", corpId);
                if (StrUtil.isBlank(corpId)) {
                    logger.error("[OAuth] corpId未配置");
                    redirectToErrorPage(response, "企微配置错误，corpId未配置");
                    return;
                }
                String oauthUrl = buildOAuthUrl(corpId, getFullDomain() + "/mobile/oauth", state);
                // logger.info("[OAuth] 跳转授权页: {}", oauthUrl);
                response.sendRedirect(oauthUrl);
                return;
            }

            // 2. 有code时必须重新登录：扫码人可能与Cookie里的不是同一个人，不能拿旧Cookie直接放行
            // logger.info("[OAuth] 回调带code, 调用acl-server登录, appId={}", config.getApplicationId());
            HttpResult<UserLoginDTO> loginResult = aclService.qywxOAuthLogin(code, config.getApplicationId());
            // logger.info("[OAuth] acl-server返回: loginResult={}, data={}", loginResult, loginResult != null ? loginResult.getData() : null);

            if (loginResult == null || loginResult.getData() == null) {
                String errorMsg = loginResult != null ? loginResult.getMsg() : "登录失败";
                logger.error("[OAuth] 登录失败: {}", errorMsg);
                redirectToErrorPage(response, errorMsg);
                return;
            }

            // 3. 登录成功，写Cookie
            UserLoginDTO userLogin = loginResult.getData();
            String cookieValue = Base64.getEncoder().encodeToString(
                    JSONUtil.parseObj(userLogin).toString().getBytes("utf-8")
            );
            // logger.info("[OAuth] 登录成功, user={}, 写入Cookie, domain=null(当前host), Secure=true, cookieValue长度={}", userLogin.getUserName(), cookieValue.length());
            // 移动端企微浏览器限制：不设置Domain(使用当前host)，Secure=true(HTTPS必需)
            // 先清理历史遗留的影子Cookie（宿主级/当前域/父域级同名变体），否则浏览器可能继续发送旧变体，
            // 服务端getCookie取第一个仍读到死token，导致登录后依旧403（登录循环）
            clearShadowCookies(response);
            FrameCookieUtils.addCookie(response, config.getCookieKey(), cookieValue, null, false, FrameCookieUtils.LOGIN_COOKIE_MAX_AGE_SECONDS, "/", true);
            FrameCookieUtils.addCookie(response, config.getPasswordCookieKey(), cookieValue, null, false, 3600 * 24 * 365 * 10, "/", true);
            // logger.info("[OAuth] Cookie写入完成, 跳转: {}", redirectUrl);
            response.sendRedirect(redirectUrl);

        } catch (Exception e) {
            logger.error("[OAuth] 处理异常", e);
            redirectToErrorPage(response, "系统错误: " + e.getMessage());
        }
    }

    /**
     * PC端企微扫码登录回调入口
     * 处理浏览器扫码授权后的回调，完成自动登录并跳转到目标页面
     *
     * @param code   企微扫码授权码
     * @param state  登录成功后回跳路径
     * @param request
     * @param response
     * @throws IOException
     */
    @GetMapping("/pc/oauth")
    public void pcOAuthCallback(@RequestParam(required = false) String code,
                                @RequestParam(required = false) String state,
                                HttpServletRequest request,
                                HttpServletResponse response) throws IOException {
        String targetPath = StrUtil.isNotBlank(state) ? state : "/";
        String redirectUrl = getFullDomain() + targetPath;
        // logger.info("[PC OAuth] 收到请求, code={}, state={}, redirectUrl={}", code, state, redirectUrl);

        try {
            // 1. 没有code时：已登录则直接渲染回调页跳转，未登录则跳企微PC扫码授权页
            if (StrUtil.isBlank(code)) {
                Cookie cookie = FrameCookieUtils.getCookie(request, config.getCookieKey());
                if (cookie != null) {
                    String accessToken = extractAccessTokenFromCookie(cookie);
                    // logger.info("[PC OAuth] Cookie已存在, token前缀={}, 准备渲染回调页跳转: {}",
                    //         StrUtil.sub(accessToken, 0, 10), redirectUrl);
                    renderPcLoginCallbackPage(response, redirectUrl, accessToken);
                    return;
                }
                String corpId = getCorpId();
                if (StrUtil.isBlank(corpId)) {
                    logger.error("[PC OAuth] corpId未配置");
                    redirectToErrorPage(response, "企微配置错误，corpId未配置");
                    return;
                }
                String oauthUrl = buildPcOAuthUrl(corpId, getFullDomain() + "/pc/oauth", state);
                // logger.info("[PC OAuth] 跳转扫码授权页: {}", oauthUrl);
                response.sendRedirect(oauthUrl);
                return;
            }

            // 2. 有code时必须重新登录：扫码人可能与Cookie里的不是同一个人，不能拿旧Cookie直接放行
            // logger.info("[PC OAuth] 回调带code, 调用acl-server登录, appId={}", config.getApplicationId());
            HttpResult<UserLoginDTO> loginResult = aclService.qywxOAuthLogin(code, config.getApplicationId());
            // logger.info("[PC OAuth] acl-server返回: loginResult={}, data={}", loginResult, loginResult != null ? loginResult.getData() : null);

            if (loginResult == null || loginResult.getData() == null) {
                String errorMsg = loginResult != null ? loginResult.getMsg() : "登录失败";
                logger.error("[PC OAuth] 登录失败: {}", errorMsg);
                redirectToErrorPage(response, errorMsg);
                return;
            }

            // 3. 登录成功，写Cookie
            UserLoginDTO userLogin = loginResult.getData();
            String accessToken = userLogin.getAccessToken();
            String cookieValue = Base64.getEncoder().encodeToString(
                    JSONUtil.parseObj(userLogin).toString().getBytes("utf-8")
            );
            // logger.info("[PC OAuth] 登录成功, user={}, token前缀={}, cookieKey={}, pwdCookieKey={}, redirectUrl={}",
            //         userLogin.getUserName(),
            //         StrUtil.sub(accessToken, 0, 10),
            //         config.getCookieKey(),
            //         config.getPasswordCookieKey(),
            //         redirectUrl);
            // 先清理历史遗留的影子Cookie，避免旧变体继续被发送导致403登录循环
            clearShadowCookies(response);
            FrameCookieUtils.addCookie(response, config.getCookieKey(), cookieValue, null, false, FrameCookieUtils.LOGIN_COOKIE_MAX_AGE_SECONDS, "/", true);
            FrameCookieUtils.addCookie(response, config.getPasswordCookieKey(), cookieValue, null, false, 3600 * 24 * 365 * 10, "/", true);
            // logger.info("[PC OAuth] Cookie写入完成, 准备渲染回调页");
            renderPcLoginCallbackPage(response, redirectUrl, accessToken);

        } catch (Exception e) {
            logger.error("[PC OAuth] 处理异常", e);
            redirectToErrorPage(response, "系统错误: " + e.getMessage());
        }
    }

    /**
     * 获取PC端企微内嵌二维码登录URL
     * 供登录页调用 wwLogin-1.0.0.js 在当前页展示二维码
     *
     * @param state 登录成功后回跳路径
     * @return 完整 qrConnect URL（含 login_type=jssdk）及构建参数
     */
    @GetMapping("/pc/qywx/qrurl")
    @ResponseBody
    public HttpResult<Map<String, String>> getPcQywxQrUrl(@RequestParam(required = false) String state) {
        String corpId = getCorpId();
        if (StrUtil.isBlank(corpId)) {
            logger.error("[PC QR] corpId未配置");
            return HttpResult.systemError("企微配置错误，corpId未配置");
        }

        String redirectUri = getFullDomain() + "/pc/oauth";
        String qrUrl = buildPcQrConnectUrl(corpId, redirectUri, state);
        if (StrUtil.isBlank(qrUrl)) {
            return HttpResult.systemError("构建扫码登录链接失败");
        }

        Map<String, String> data = new HashMap<>();
        data.put("url", qrUrl);
        data.put("appid", corpId);
        data.put("agentid", config.getAgentId());
        data.put("redirectUri", encodeUtf8(redirectUri));
        data.put("state", encodeUtf8(StrUtil.isNotBlank(state) ? state : ""));
        // logger.info("[PC QR] 生成内嵌二维码URL, state传入={}, redirectUri={}, appid={}, agentid={}, qrUrl={}",
        //         state, redirectUri, corpId, config.getAgentId(), qrUrl);
        return HttpResult.success(data);
    }

    /**
     * 构建企微OAuth授权URL
     */
    private String buildOAuthUrl(String corpId, String redirectUri, String state) {
        try {
            String encodedUri = URLEncoder.encode(redirectUri, "UTF-8");
            return "https://open.weixin.qq.com/connect/oauth2/authorize"
                    + "?appid=" + corpId
                    + "&redirect_uri=" + encodedUri
                    + "&response_type=code"
                    + "&scope=snsapi_base"
                    + "&agentid=" + config.getAgentId()
                    + "&state=" + (StrUtil.isNotBlank(state) ? state : "")
                    + "#wechat_redirect";
        } catch (Exception e) {
            logger.error("构建OAuth URL失败", e);
            return "";
        }
    }

    /**
     * URL编码工具方法
     */
    private String encodeUtf8(String value) {
        try {
            return URLEncoder.encode(value, "UTF-8");
        } catch (UnsupportedEncodingException e) {
            logger.error("URL编码失败", e);
            return value;
        }
    }

    /**
     * 从登录 Cookie 中解析 accessToken
     */
    private String extractAccessTokenFromCookie(Cookie cookie) {
        try {
            String jsonStr = new String(Base64.getDecoder().decode(cookie.getValue()), "utf-8");
            JSONObject userObj = JSONUtil.parseObj(jsonStr);
            return userObj.getStr("accessToken");
        } catch (Exception e) {
            logger.error("[PC OAuth] 从Cookie解析token失败", e);
            return "";
        }
    }

    /**
     * 构建企微PC端扫码登录授权URL
     */
    private String buildPcOAuthUrl(String corpId, String redirectUri, String state) {
        try {
            String encodedUri = URLEncoder.encode(redirectUri, "UTF-8");
            return "https://open.work.weixin.qq.com/wwopen/sso/qrConnect"
                    + "?appid=" + corpId
                    + "&agentid=" + config.getAgentId()
                    + "&redirect_uri=" + encodedUri
                    + "&state=" + (StrUtil.isNotBlank(state) ? state : "");
        } catch (Exception e) {
            logger.error("构建PC扫码URL失败", e);
            return "";
        }
    }

    /**
     * 构建企微PC端内嵌二维码登录URL（login_type=jssdk）
     */
    private String buildPcQrConnectUrl(String corpId, String redirectUri, String state) {
        try {
            String encodedUri = URLEncoder.encode(redirectUri, "UTF-8");
            String encodedState = URLEncoder.encode(StrUtil.isNotBlank(state) ? state : "", "UTF-8");
            return "https://open.work.weixin.qq.com/wwopen/sso/qrConnect"
                    + "?appid=" + corpId
                    + "&agentid=" + config.getAgentId()
                    + "&redirect_uri=" + encodedUri
                    + "&state=" + encodedState
                    + "&login_type=jssdk";
        } catch (Exception e) {
            logger.error("构建PC内嵌二维码URL失败", e);
            return "";
        }
    }

    /**
     * 清理登录Cookie的全部历史变体（宿主级/当前域/父域级同名"影子"Cookie）。
     * 本控制器写入Cookie时不带Domain（宿主级），无法覆盖早年以当前域或父域写入的同名变体，
     * 浏览器会把多个变体一起发出，服务端getCookie取第一个可能命中已失效的旧token导致403循环。
     * 必须先于写新Cookie调用（删除与新增按Set-Cookie顺序生效，后者覆盖前者）。
     */
    private void clearShadowCookies(HttpServletResponse response) {
        clearShadowCookies(response, config.getCookieKey());
        clearShadowCookies(response, config.getPasswordCookieKey());
    }

    private void clearShadowCookies(HttpServletResponse response, String cookieName) {
        try {
            // 当前域变体（如 Domain=bms.ecog.com.cn，PC登录FrameController写入）
            FrameCookieUtils.delCookie(response, cookieName, config.getDomainAddress(), "/");
            // 宿主级与父域级变体
            FrameCookieUtils.delShadowCookies(response, cookieName, config.getDomainAddress());
        } catch (Exception e) {
            // 清理影子Cookie是尽力而为的操作，任何失败都不能中断登录主流程
            logger.warn("[OAuth] 清理影子Cookie失败, name={}", cookieName, e);
        }
    }

    /**
     * 获取企微corpId
     * 从配置文件中读取
     */
    private String getCorpId() {
        return config.getCorpId();
    }

    /**
     * 获取完整的域名地址（自动补全协议前缀）
     */
    private String getFullDomain() {
        String domain = config.getDomainAddress();
        if (StrUtil.isNotBlank(domain) && !domain.startsWith("http://") && !domain.startsWith("https://")) {
            domain = "https://" + domain;
        }
        return domain;
    }

    /**
     * 跳转到企微登录错误提示页面
     */
    private void redirectToErrorPage(HttpServletResponse response, String errorMsg) throws IOException {
        String errorPage = getFullDomain() + "/views/m/error/qywx_login_error.html"
                + "?msg=" + java.net.URLEncoder.encode(StrUtil.isNotBlank(errorMsg) ? errorMsg : "登录失败", "UTF-8");
        // logger.info("[OAuth] 跳转登录错误页: {}", errorPage);
        response.sendRedirect(errorPage);
    }

    /**
     * 渲染PC端企微登录成功回调页
     * 扫码成功后由企微跳转到 /pc/oauth，后端已写入 Cookie，此页面负责把 token 写入 localStorage 再跳转。
     * BMS 前端拦截器（index.js）以 localStorage 中的 access_token 判断是否登录，所以必须在此同步 token。
     */
    private void renderPcLoginCallbackPage(HttpServletResponse response, String redirectUrl, String accessToken) throws IOException {
        response.setContentType("text/html;charset=UTF-8");
        // 对嵌入 JS 字符串的参数做简单转义，防止破坏单引号字符串
        String safeUrl = redirectUrl.replace("\\", "\\\\").replace("'", "\\'").replace("\"", "\\\"");
        String safeToken = accessToken == null ? "" : accessToken.replace("\\", "\\\\").replace("'", "\\'").replace("\"", "\\\"");

        // logger.info("[PC OAuth] 渲染回调页, redirectUrl={}, token前缀={}", redirectUrl, StrUtil.sub(accessToken, 0, 10));

        String html = "<!DOCTYPE html>\n"
                + "<html>\n"
                + "<head>\n"
                + "  <meta charset=\"UTF-8\">\n"
                + "  <title>登录中...</title>\n"
                + "</head>\n"
                + "<body>\n"
                + "  <div id=\"debug\" style=\"text-align:center;padding-top:30px;color:#666;\">登录中，请稍候...</div>\n"
                + "  <script>\n"
                + "    (function() {\n"
                + "      var redirectUrl = '" + safeUrl + "';\n"
                + "      var token = '" + safeToken + "';\n"
                + "      var storageKey = 'layui-ecog-admin';\n"
                + "      function log(msg) {\n"
                + "        console.log('[PC OAuth CB]', msg);\n"
                + "        var debug = document.getElementById('debug');\n"
                + "        if (debug) debug.innerHTML += '<br>' + msg;\n"
                + "      }\n"
                + "      try {\n"
                + "        log('redirectUrl=' + redirectUrl);\n"
                + "        log('tokenLen=' + (token ? token.length : 0));\n"
                + "        if (!token) throw new Error('登录凭证为空');\n"
                + "        var before = localStorage.getItem(storageKey);\n"
                + "        log('before=' + before);\n"
                + "        var data = {};\n"
                + "        try { data = JSON.parse(before) || {}; } catch(e) {}\n"
                + "        data.access_token = token;\n"
                + "        localStorage.setItem(storageKey, JSON.stringify(data));\n"
                + "        log('after=' + localStorage.getItem(storageKey));\n"
                + "        log('准备跳转');\n"
                + "        location.replace(redirectUrl);\n"
                + "      } catch (e) {\n"
                + "        console.error('[PC OAuth] 回调处理失败', e);\n"
                + "        log('ERROR: ' + e.message);\n"
                + "        location.replace('/#/user/login');\n"
                + "      }\n"
                + "    })();\n"
                + "  </script>\n"
                + "</body>\n"
                + "</html>";

        PrintWriter out = response.getWriter();
        out.print(html);
        out.flush();
    }
}

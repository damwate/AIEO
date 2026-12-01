package com.ecog.web.bms.utils;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import javax.servlet.http.Cookie;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;

/**
 * @Author xiashenbin
 * @Date 2017/9/30 下午5:20
 */
public class FrameCookieUtils {

    private static final Logger logger = LoggerFactory.getLogger(FrameCookieUtils.class);
    //主登录Cookie与ACL新签发token一致为30天；其他Cookie属性保持原样
    public static final int LOGIN_COOKIE_MAX_AGE_SECONDS = 2592000;
    /**
     * 添加一个新Cookie
     *
     * @author zifangsky
     * @param response
     *            HttpServletResponse
     * @param cookie
     *            新cookie
     *
     * @return null
     */
    public static void addCookie(HttpServletResponse response, Cookie cookie) {
        if (cookie != null)
        {response.addCookie(cookie);}
    }

    /**
     * 添加一个新Cookie
     *
     * @author zifangsky
     * @param response
     *            HttpServletResponse
     * @param cookieName
     *            cookie名称
     * @param cookieValue
     *            cookie值
     * @param domain
     *            cookie所属的子域
     * @param httpOnly
     *            是否将cookie设置成HttpOnly
     * @param maxAge
     *            设置cookie的最大生存期
     * @param path
     *            设置cookie路径
     * @param secure
     *            是否只允许HTTPS访问
     *
     * @return null
     */
    public static void addCookie(HttpServletResponse response, String cookieName, String cookieValue, String domain,
                                 boolean httpOnly, int maxAge, String path, boolean secure) {
        if (cookieName != null && !cookieName.equals("")) {
            if (cookieValue == null)
            {cookieValue = "";}

            Cookie newCookie = new Cookie(cookieName, cookieValue);
            if (domain != null)
            {newCookie.setDomain(domain);}
            newCookie.setHttpOnly(httpOnly);
            if (maxAge > 0)
            {newCookie.setMaxAge(maxAge);}

            if (path == null)
            {newCookie.setPath("/");}
            else
            {newCookie.setPath(path);}
            newCookie.setSecure(secure);
            addCookie(response, newCookie);
        }
    }

    /**
     * 添加一个新Cookie
     *
     * @author zifangsky
     * @param response
     *            HttpServletResponse
     * @param cookieName
     *            cookie名称
     * @param cookieValue
     *            cookie值
     * @param domain
     *            cookie所属的子域
     *
     * @return null
     */
    public static void addCookie(HttpServletResponse response, String cookieName, String cookieValue, String domain) {
        addCookie(response, cookieName, cookieValue, domain, true, LOGIN_COOKIE_MAX_AGE_SECONDS, "/", false);
    }

    /**
     * 添加一个新Cookie
     *
     * @author zifangsky
     * @param response
     *            HttpServletResponse
     * @param cookieName
     *            cookie名称
     * @param cookieValue
     *            cookie值
     * @param domain
     *            cookie所属的子域
     *
     * @return null
     */
    public static void addLongCookie(HttpServletResponse response, String cookieName, String cookieValue, String domain) {
        addCookie(response, cookieName, cookieValue, domain, true, 3600 * 24 * 365 * 10, "/", false);
    }

    /**
     * 根据Cookie名获取对应的Cookie
     *
     * @author zifangsky
     * @param request
     *            HttpServletRequest
     * @param cookieName
     *            cookie名称
     *
     * @return 对应cookie，如果不存在则返回null
     */
    public static Cookie getCookie(HttpServletRequest request, String cookieName) {
        Cookie[] cookies = request.getCookies();

        if (cookies == null || cookieName == null || cookieName.equals(""))
        {return null;}

        for (Cookie c : cookies) {
            if (c.getName().equals(cookieName))
            {return (Cookie) c;}
        }
        return null;
    }

    /**
     * 获取指定名称的全部Cookie（同名Cookie可能因历史Domain/Path不同在浏览器里并存多个变体）。
     *
     * @param request
     *            HttpServletRequest
     * @param cookieName
     *            cookie名称
     * @return 同名Cookie列表，无则返回空列表
     */
    public static java.util.List<Cookie> getCookies(HttpServletRequest request, String cookieName) {
        java.util.List<Cookie> result = new java.util.ArrayList<>();
        Cookie[] cookies = request.getCookies();
        if (cookies == null || cookieName == null || cookieName.equals("")) {
            return result;
        }
        for (Cookie c : cookies) {
            if (c.getName().equals(cookieName)) {
                result.add(c);
            }
        }
        return result;
    }

    /**
     * 根据Cookie名获取对应的Cookie值
     *
     * @author zifangsky
     * @param request
     *            HttpServletRequest
     * @param cookieName
     *            cookie名称
     *
     * @return 对应cookie值，如果不存在则返回null
     */
    public static String getCookieValue(HttpServletRequest request, String cookieName) {
        Cookie cookie = getCookie(request, cookieName);
        if (cookie == null)
        {return null;}
        else
        {return cookie.getValue();}
    }

    /**
     * 删除指定Cookie
     *
     * @author zifangsky
     * @param response
     *            HttpServletResponse
     * @param cookie
     *            待删除cookie
     */
    public static void delCookie(HttpServletResponse response, Cookie cookie) {
        if (cookie != null) {
            cookie.setPath("/");
            cookie.setMaxAge(0);
            cookie.setValue(null);

            response.addCookie(cookie);
        }
    }

    /**
     * 根据cookie名删除指定的cookie
     *
     * @author zifangsky
     * @param request
     *            HttpServletRequest
     * @param response
     *            HttpServletResponse
     * @param cookieName
     *            待删除cookie名
     */
    public static void delCookie(HttpServletRequest request, HttpServletResponse response, String cookieName) {
        Cookie c = getCookie(request, cookieName);
        if (c != null && c.getName().equals(cookieName)) {
            delCookie(response, c);
        }
    }

    /**
     * 清除历史遗留的不同作用域同名Cookie（宿主级/父域级"影子"Cookie）。
     * 登录写入的Cookie带Domain属性，只能覆盖同作用域的旧值；浏览器里若残留早年
     * 以宿主级或父域级（.主域）写入的同名Cookie，会与新Cookie并存，且按创建时间
     * 排在Cookie头前面，服务端getCookie取第一个导致永远读到失效登录态（登录循环）。
     * 登录成功与退出时调用，把这两类变体一并置过期。
     *
     * @param response
     *            HttpServletResponse
     * @param cookieName
     *            cookie名称
     * @param domain
     *            当前登录态Cookie写入所用域（如 bms.ecog.com.cn）
     */
    public static void delShadowCookies(HttpServletResponse response, String cookieName, String domain) {
        // 宿主级变体（写入时不带Domain）
        delCookie(response, cookieName, null, "/");
        // 父域级变体（历史配置可能以 .主域 写入；浏览器按 RFC6265 归一化掉前导点，
        // 删除时必须用不带点的主域，带点写法会被 Tomcat Rfc6265CookieProcessor 拒绝）
        if (domain != null && domain.indexOf('.') > 0) {
            delCookie(response, cookieName, domain.substring(domain.indexOf('.') + 1), "/");
        }
    }

    /**
     * 按名称+域名+路径删除Cookie（用于删除带Domain属性写入的Cookie变体）
     *
     * @param response
     *            HttpServletResponse
     * @param cookieName
     *            待删除cookie名
     * @param domain
     *            cookie所属的子域（必须与写入时一致才删得掉）
     * @param path
     *            cookie路径（必须与写入时一致才删得掉）
     */
    public static void delCookie(HttpServletResponse response, String cookieName, String domain, String path) {
        if (cookieName == null || cookieName.equals("")) {
            return;
        }
        Cookie cookie = new Cookie(cookieName, "");
        if (domain != null && !domain.equals("")) {
            cookie.setDomain(domain);
        }
        cookie.setPath(path == null || path.equals("") ? "/" : path);
        cookie.setMaxAge(0);
        cookie.setHttpOnly(true);
        try {
            response.addCookie(cookie);
        } catch (Exception ex) {
            // 清理影子Cookie是尽力而为的操作，任何失败都不能中断登录主流程
            logger.warn("删除Cookie失败 name={} domain={}", cookieName, domain, ex);
        }
    }

    /**
     * 根据cookie名修改指定的cookie
     *
     * @author zifangsky
     * @param request
     *            HttpServletRequest
     * @param response
     *            HttpServletResponse
     * @param cookieName
     *            cookie名
     * @param cookieValue
     *            修改之后的cookie值
     * @param domain
     *            修改之后的domain值
     */
    public static void editCookie(HttpServletRequest request, HttpServletResponse response, String cookieName,
                                  String cookieValue, String domain) {
        Cookie c = getCookie(request, cookieName);
        if (c != null && cookieName != null && !cookieName.equals("") && c.getName().equals(cookieName)) {
            addCookie(response, cookieName, cookieValue, domain);
        }
    }
}

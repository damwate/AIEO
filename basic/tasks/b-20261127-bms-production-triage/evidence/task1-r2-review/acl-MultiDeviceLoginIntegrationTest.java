package com.ecog.acl;

import cn.hutool.crypto.SecureUtil;
import com.baomidou.mybatisplus.mapper.EntityWrapper;
import com.ecog.acl.api.UserController;
import com.ecog.acl.api.dto.UserLoginDTO;
import com.ecog.acl.api.param.UserLoginParam;
import com.ecog.acl.bo.UserLoginBO;
import com.ecog.acl.common.HttpResult;
import com.ecog.acl.entity.User;
import com.ecog.acl.entity.UserToken;
import com.ecog.acl.mvc.AuthInterceptor;
import com.ecog.acl.service.UserService;
import com.ecog.acl.service.UserTokenService;
import com.ecog.acl.service.WorkWechatService;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.junit4.SpringRunner;

import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.mockito.Mockito.when;

@RunWith(SpringRunner.class)
@SpringBootTest(classes = ServerApplication.class, webEnvironment = SpringBootTest.WebEnvironment.NONE, properties = {
        "eureka.client.enabled=false",
        "spring.cloud.discovery.enabled=false",
        "spring.cloud.config.discovery.enabled=false"
})
@ActiveProfiles("dev")
public class MultiDeviceLoginIntegrationTest {

    private static final String APP_ID = "app101";
    private static final long THIRTY_DAYS_MS = 2592000L * 1000L;

    @Autowired
    private UserService userService;
    @Autowired
    private UserTokenService userTokenService;
    @Autowired
    private UserController userController;
    @Autowired
    private AuthInterceptor authInterceptor;

    @MockBean
    private WorkWechatService workWechatService;

    private final Set<String> testTokens = ConcurrentHashMap.newKeySet();

    @After
    public void cleanUpTestTokens() {
        for (String token : testTokens) {
            userTokenService.deleteByToken(token);
        }
    }

    @Test
    public void accountTokensCoexistAndLogoutOnlyRevokesCurrentToken() {
        String username = requiredEnv("ACL_ADMIN_USERNAME");
        String password = requiredEnv("ACL_ADMIN_PASSWORD");

        User query = new User();
        query.setUserName(username);
        Integer userId = userService.selectOne(new EntityWrapper<>(query)).getId();
        Set<String> baseline = activeTokenIds(userId);
        UserLoginDTO loginA = loginAccount(username, password);
        long beforeA = System.currentTimeMillis();
        String tokenA = register(loginA.getAccessToken());
        long afterA = System.currentTimeMillis();
        assertThirtyDays(tokenA, beforeA, afterA);
        String tokenB = register(loginAccount(username, password).getAccessToken());

        assertNotEquals(tokenA, tokenB);
        assertEquals(32, tokenA.length());
        assertEquals(32, tokenB.length());
        assertValid(tokenA, userId);
        assertValid(tokenB, userId);
        assertActiveTokens(userId, baseline, tokenA, tokenB);
        assertEquals(HttpStatus.OK, userController.getUserMenuTreeList(tokenA).getCode());
        assertEquals(HttpStatus.OK, userController.getUserConfigList(tokenB).getCode());
        assertInterceptor(tokenA, true);

        assertEquals(HttpStatus.OK, userController.logout(tokenA).getCode());
        assertNull(userTokenService.getById(tokenA));
        assertValid(tokenB, userId);
        assertActiveTokens(userId, baseline, tokenB);
        assertInvalidEverywhere(tokenA);

        assertEquals(HttpStatus.OK, userController.logout(tokenA).getCode());
        assertValid(tokenB, userId);
        assertEquals(HttpStatus.OK, userController.logout(tokenB).getCode());
        assertInvalidEverywhere(tokenB);
        assertActiveTokens(userId, baseline);
    }

    @Test
    public void qywxOAuthUsesIndependentRandomTokensAndSameThirtyDays() {
        User boundUser = findQywxBoundUser();
        Integer userId = boundUser.getId();
        Set<String> baseline = activeTokenIds(userId);
        when(workWechatService.getUserInfoByCode("TEST-OAUTH-CODE")).thenReturn(boundUser.getQywxUserId());

        long beforeA = System.currentTimeMillis();
        UserLoginDTO loginA = userController.qywxOAuthLogin("TEST-OAUTH-CODE", APP_ID);
        long afterA = System.currentTimeMillis();
        assertEquals(HttpStatus.OK, loginA.getCode());
        String tokenA = register(loginA.getData().getAccessToken());
        assertThirtyDays(tokenA, beforeA, afterA);

        UserLoginDTO loginB = userController.qywxOAuthLogin("TEST-OAUTH-CODE", APP_ID);
        assertEquals(HttpStatus.OK, loginB.getCode());
        String tokenB = register(loginB.getData().getAccessToken());
        assertNotEquals(tokenA, tokenB);
        assertValid(tokenA, userId);
        assertValid(tokenB, userId);
        assertActiveTokens(userId, baseline, tokenA, tokenB);

        userController.logout(tokenA);
        assertInvalidEverywhere(tokenA);
        assertValid(tokenB, userId);
        assertActiveTokens(userId, baseline, tokenB);
    }

    @Test
    public void concurrentQywxLoginsKeepTwoDistinctValidTokens() throws Exception {
        User boundUser = findQywxBoundUser();
        Integer userId = boundUser.getId();
        Set<String> baseline = activeTokenIds(userId);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Future<String> futureA = executor.submit(() -> concurrentQywxLogin(boundUser, ready, start));
            Future<String> futureB = executor.submit(() -> concurrentQywxLogin(boundUser, ready, start));
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            String tokenA = futureA.get(60, TimeUnit.SECONDS);
            String tokenB = futureB.get(60, TimeUnit.SECONDS);
            assertNotEquals(tokenA, tokenB);
            assertValid(tokenA, userId);
            assertValid(tokenB, userId);
            assertActiveTokens(userId, baseline, tokenA, tokenB);
        } finally {
            start.countDown();
            executor.shutdownNow();
        }
    }

    @Test
    public void expiredTokenIsRejectedEverywhere() {
        User boundUser = findQywxBoundUser();
        String expired = register(userService.qywxLogin(boundUser, APP_ID, -1).getAccessToken());
        assertInvalidEverywhere(expired);
        // expire_time在真实库为NOT NULL；NULL语义由UserTokenTest固定时间单元测试覆盖。
    }

    @Test
    public void persistenceFailureNeverReturnsAnUnusableToken() {
        User boundUser = findQywxBoundUser();
        String oversizedAppId = new String(new char[256]).replace('\0', 'x');
        UserLoginBO result = null;
        try {
            result = userService.qywxLogin(boundUser, oversizedAppId, 3600);
        } catch (RuntimeException expected) {
            // Real dev database rejects the oversized key; no token may be returned.
        } finally {
            for (UserToken token : activeTokensByApp(oversizedAppId)) {
                register(token.getId());
            }
        }
        assertNull("A failed insert must not return a usable login token", result);
    }

    private UserLoginDTO loginAccount(String username, String password) {
        UserLoginParam param = new UserLoginParam();
        param.setUserName(username);
        param.setPassWord(SecureUtil.md5(password).toLowerCase());
        param.setAppId(APP_ID);
        HttpResult<UserLoginDTO> result = userController.login(param);
        assertEquals(HttpStatus.OK, result.getCode());
        return result.getData();
    }

    private String concurrentQywxLogin(User user, CountDownLatch ready, CountDownLatch start) throws Exception {
        ready.countDown();
        if (!start.await(10, TimeUnit.SECONDS)) {
            throw new IllegalStateException("Concurrent start timeout");
        }
        UserLoginBO login = userService.qywxLogin(user, APP_ID, 3600);
        assertNotNull(login);
        return register(login.getAccessToken());
    }

    private User findQywxBoundUser() {
        EntityWrapper<User> wrapper = new EntityWrapper<>();
        wrapper.isNotNull("qywx_user_id").ne("qywx_user_id", "");
        List<User> users = userService.selectList(wrapper);
        assertFalse("No dev user with bound qywx_user_id", users.isEmpty());
        return users.get(0);
    }

    private String register(String token) {
        assertNotNull(token);
        testTokens.add(token);
        return token;
    }

    private Set<String> activeTokenIds(Integer userId) {
        Set<String> result = new HashSet<>();
        for (UserToken token : activeTokensByApp(APP_ID)) {
            if (userId.equals(token.getUserId())) {
                result.add(token.getId());
            }
        }
        return result;
    }

    private List<UserToken> activeTokensByApp(String appId) {
        EntityWrapper<UserToken> wrapper = new EntityWrapper<>();
        wrapper.eq("app_id", appId);
        return userTokenService.selectList(wrapper);
    }

    private void assertActiveTokens(Integer userId, Set<String> baseline, String... newTokens) {
        Set<String> expected = new HashSet<>(baseline);
        expected.addAll(java.util.Arrays.asList(newTokens));
        assertEquals(expected, activeTokenIds(userId));
    }

    private void assertThirtyDays(String token, long start, long end) {
        long actual = userTokenService.getById(token).getExpireTime().getTime();
        assertTrue(actual >= start + THIRTY_DAYS_MS);
        assertTrue(actual <= end + THIRTY_DAYS_MS);
    }

    private void assertValid(String token, Integer expectedUserId) {
        UserToken stored = userTokenService.getById(token);
        assertNotNull(stored);
        assertEquals(expectedUserId, stored.getUserId());
        assertEquals(APP_ID, stored.getAppId());
        assertTrue(stored.isValid(new Date()));
        assertEquals(HttpStatus.OK, userController.getUserByToken(token).getCode());
    }

    private void assertInvalidEverywhere(String token) {
        assertEquals(HttpStatus.NOT_FOUND, userController.getUserByToken(token).getCode());
        assertEquals(HttpStatus.NOT_FOUND, userController.getUserMenuTreeList(token).getCode());
        assertEquals(HttpStatus.NOT_FOUND, userController.getUserConfigList(token).getCode());
        assertInterceptor(token, false);
    }

    private void assertInterceptor(String token, boolean expected) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRequestURI("/user/modifypassword");
        request.setParameter("accessToken", token);
        MockHttpServletResponse response = new MockHttpServletResponse();
        assertEquals(expected, authInterceptor.preHandle(request, response, new Object()));
        if (!expected) {
            assertTrue(response.getContentAsString().contains("UNAUTHORIZED"));
        }
    }

    private String requiredEnv(String name) {
        String value = System.getenv(name);
        assertNotNull("Missing environment variable " + name, value);
        return value;
    }
}

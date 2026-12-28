package com.testnexus.config;

import com.testnexus.entity.User;
import com.testnexus.security.JwtUtil;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Method;

import static org.junit.jupiter.api.Assertions.*;

class ConfigurationSecurityTest {

    private static final String VALID_TEST_SECRET = "0123456789abcdef0123456789abcdef";

    @Test
    void validationPassesWithRequiredConfigAndMailDisabled() {
        MockEnvironment env = new MockEnvironment()
                .withProperty("spring.datasource.username", "test_user")
                .withProperty("spring.datasource.password", "test_pass")
                .withProperty("jwt.secret", VALID_TEST_SECRET)
                .withProperty("app.mail.enabled", "false");

        EnvironmentValidationConfig validator = new EnvironmentValidationConfig(env);
        assertDoesNotThrow(validator::validateRequiredConfiguration);
    }

    @Test
    void validationFailsClearlyWhenRequiredSecretsAreMissingOrBlank() {
        MockEnvironment env = new MockEnvironment()
                .withProperty("spring.datasource.username", " ")
                .withProperty("jwt.secret", "short-secret");

        EnvironmentValidationConfig validator = new EnvironmentValidationConfig(env);
        IllegalStateException ex = assertThrows(IllegalStateException.class, validator::validateRequiredConfiguration);
        String msg = ex.getMessage();
        assertTrue(msg.contains("DB_USERNAME"));
        assertTrue(msg.contains("DB_PASSWORD"));
        assertTrue(msg.contains("JWT_SECRET"));
        assertFalse(msg.contains("short-secret"), "Error message must never leak secret values");
    }

    @Test
    void validationRequiresMailCredentialsWhenMailIsEnabled() {
        MockEnvironment env = new MockEnvironment()
                .withProperty("spring.datasource.username", "test_user")
                .withProperty("spring.datasource.password", "test_pass")
                .withProperty("jwt.secret", VALID_TEST_SECRET)
                .withProperty("app.mail.enabled", "true");

        EnvironmentValidationConfig validator = new EnvironmentValidationConfig(env);
        IllegalStateException ex = assertThrows(IllegalStateException.class, validator::validateRequiredConfiguration);
        assertTrue(ex.getMessage().contains("MAIL_FROM"));
        assertTrue(ex.getMessage().contains("MAIL_USERNAME"));
        assertTrue(ex.getMessage().contains("MAIL_PASSWORD"));

        env.withProperty("app.mail.from", "sender@example.com")
                .withProperty("spring.mail.username", "smtp_user")
                .withProperty("spring.mail.password", "smtp_pass");
        assertDoesNotThrow(validator::validateRequiredConfiguration);
    }

    @Test
    void jwtUtilValidatesSecretAndRoundTripsToken() throws Exception {
        JwtUtil jwtUtil = new JwtUtil();
        ReflectionTestUtils.setField(jwtUtil, "secret", "too-short");
        ReflectionTestUtils.setField(jwtUtil, "expirationMs", 60_000L);
        Method validate = JwtUtil.class.getDeclaredMethod("validateConfig");
        validate.setAccessible(true);

        var invEx = assertThrows(java.lang.reflect.InvocationTargetException.class, () -> validate.invoke(jwtUtil));
        assertInstanceOf(IllegalStateException.class, invEx.getCause());

        ReflectionTestUtils.setField(jwtUtil, "secret", VALID_TEST_SECRET);
        assertDoesNotThrow(() -> validate.invoke(jwtUtil));

        User user = User.builder().id(1L).name("Tester").email("tester@example.com").role(User.Role.ROLE_STUDENT).build();
        String token = jwtUtil.generateToken(user, "session-123");
        assertTrue(jwtUtil.isTokenValid(token));
        assertEquals("tester@example.com", jwtUtil.extractEmail(token));
        assertEquals(1L, jwtUtil.extractUserId(token));
        assertEquals("session-123", jwtUtil.extractSessionId(token));
    }
}

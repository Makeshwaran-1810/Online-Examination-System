package com.testnexus.config;

import jakarta.annotation.PostConstruct;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Fails fast on startup with a clear error message if required credentials or
 * secrets are missing, blank, or invalid. Never logs or includes secret values.
 */
@Component
public class EnvironmentValidationConfig {
    private static final int MIN_JWT_SECRET_BYTES = 32;
    private final Environment environment;

    public EnvironmentValidationConfig(Environment environment) {
        this.environment = environment;
    }

    @PostConstruct
    public void validateRequiredConfiguration() {
        List<String> errors = new ArrayList<>();

        requireNonBlank("spring.datasource.username", "DB_USERNAME", errors);
        requireNonBlank("spring.datasource.password", "DB_PASSWORD", errors);

        String jwtSecret = readProperty("jwt.secret");
        if (jwtSecret == null || jwtSecret.isBlank()) {
            errors.add("JWT_SECRET (jwt.secret) is required and cannot be blank");
        } else if (jwtSecret.getBytes(StandardCharsets.UTF_8).length < MIN_JWT_SECRET_BYTES) {
            errors.add("JWT_SECRET must be at least 32 bytes (256 bits) for HS256");
        }

        boolean mailEnabled = Boolean.parseBoolean(environment.getProperty("app.mail.enabled", "false"));
        if (mailEnabled) {
            requireNonBlank("app.mail.from", "MAIL_FROM", errors);
            requireNonBlank("spring.mail.username", "MAIL_USERNAME", errors);
            requireNonBlank("spring.mail.password", "MAIL_PASSWORD", errors);
        }

        if (!errors.isEmpty()) {
            throw new IllegalStateException("Application configuration validation failed:\n - " + String.join("\n - ", errors));
        }
    }

    private void requireNonBlank(String propertyName, String envVarName, List<String> errors) {
        String value = readProperty(propertyName);
        if (value == null || value.isBlank()) {
            errors.add(envVarName + " (" + propertyName + ") is required and cannot be blank");
        }
    }

    private String readProperty(String propertyName) {
        try {
            return environment.getProperty(propertyName);
        } catch (IllegalArgumentException unresolved) {
            return null;
        }
    }
}

package com.testnexus.service;

import com.testnexus.config.AsyncConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.util.function.BiConsumer;
import java.util.function.LongConsumer;

/**
 * Separate Spring-managed bean for dispatching plagiarism analysis onto the
 * bounded {@code jplag-} executor, avoiding {@code @Async} self-invocation and
 * circular bean dependencies.
 */
@Service
public class PlagiarismJobRunner {
    private static final Logger log = LoggerFactory.getLogger(PlagiarismJobRunner.class);

    @Async(AsyncConfig.PLAGIARISM_EXECUTOR_BEAN)
    public void executeAsync(Long runId, LongConsumer task, BiConsumer<Long, String> onFailure) {
        try {
            task.accept(runId);
        } catch (Throwable t) {
            log.error("Async plagiarism run {} failed unexpectedly: {}", runId, t.getMessage());
            String reason = (t.getMessage() == null || t.getMessage().isBlank())
                ? t.getClass().getSimpleName()
                : t.getMessage();
            try {
                onFailure.accept(runId, reason);
            } catch (Throwable secondary) {
                log.error("Failed to persist FAILED state for plagiarism run {}: {}", runId, secondary.getMessage());
            }
        }
    }
}

package com.testnexus.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.util.concurrent.Executor;

/**
 * Configures a bounded async executor dedicated to CPU-bound JPlag analysis so
 * plagiarism scans never execute on Tomcat HTTP request threads.
 */
@Configuration
@EnableAsync
public class AsyncConfig {

    public static final String PLAGIARISM_EXECUTOR_BEAN = "plagiarismTaskExecutor";

    @Bean(name = PLAGIARISM_EXECUTOR_BEAN)
    public Executor plagiarismTaskExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(2);
        executor.setQueueCapacity(10);
        executor.setThreadNamePrefix("jplag-");
        executor.setWaitForTasksToCompleteOnShutdown(true);
        executor.setAwaitTerminationSeconds(15);
        executor.initialize();
        return executor;
    }
}

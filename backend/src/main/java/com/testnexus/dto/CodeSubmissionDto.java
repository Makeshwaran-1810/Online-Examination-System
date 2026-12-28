package com.testnexus.dto;

import java.time.LocalDateTime;

/**
 * Projection DTO for persisted student coding submissions (attempt_code_submissions).
 * Avoids exposing lazy JPA proxies or unrelated User fields.
 */
public class CodeSubmissionDto {

    public static class Response {
        private Long id;
        private Long attemptId;
        private Long examId;
        private Long studentId;
        private String studentName;
        private Long questionId;
        private String questionTitle;
        private String language;
        private Integer languageId;
        private String sourceCode;
        private boolean submitted;
        private LocalDateTime submittedAt;
        private String status;
        private Double scoreObtained;
        private String testResultsJson;

        public Response() {}

        public static Builder builder() { return new Builder(); }
        public static class Builder {
            private final Response r = new Response();
            public Builder id(Long id) { r.id = id; return this; }
            public Builder attemptId(Long id) { r.attemptId = id; return this; }
            public Builder examId(Long id) { r.examId = id; return this; }
            public Builder studentId(Long id) { r.studentId = id; return this; }
            public Builder studentName(String s) { r.studentName = s; return this; }
            public Builder questionId(Long id) { r.questionId = id; return this; }
            public Builder questionTitle(String s) { r.questionTitle = s; return this; }
            public Builder language(String s) { r.language = s; return this; }
            public Builder languageId(Integer id) { r.languageId = id; return this; }
            public Builder sourceCode(String s) { r.sourceCode = s; return this; }
            public Builder submitted(boolean b) { r.submitted = b; return this; }
            public Builder submittedAt(LocalDateTime t) { r.submittedAt = t; return this; }
            public Builder status(String s) { r.status = s; return this; }
            public Builder scoreObtained(Double d) { r.scoreObtained = d; return this; }
            public Builder testResultsJson(String s) { r.testResultsJson = s; return this; }
            public Response build() { return r; }
        }

        public Long getId() { return id; }
        public Long getAttemptId() { return attemptId; }
        public Long getExamId() { return examId; }
        public Long getStudentId() { return studentId; }
        public String getStudentName() { return studentName; }
        public Long getQuestionId() { return questionId; }
        public String getQuestionTitle() { return questionTitle; }
        public String getLanguage() { return language; }
        public Integer getLanguageId() { return languageId; }
        public String getSourceCode() { return sourceCode; }
        public boolean isSubmitted() { return submitted; }
        public LocalDateTime getSubmittedAt() { return submittedAt; }
        public String getStatus() { return status; }
        public Double getScoreObtained() { return scoreObtained; }
        public String getTestResultsJson() { return testResultsJson; }
    }
}

-- =============================================================================
-- MASTER SYSTEM SCHEMA (01_schema.sql)
-- Target: MySQL 8.0+ | Enterprise Multi-Tenant SaaS Edition
-- Normalized relational schema with proper foreign keys, indexes, constraints.
-- =============================================================================

CREATE DATABASE IF NOT EXISTS online_exam_db;
USE online_exam_db;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS webcam_snapshots;
DROP TABLE IF EXISTS user_sessions;
DROP TABLE IF EXISTS refresh_tokens;
DROP TABLE IF EXISTS certificates;
DROP TABLE IF EXISTS exam_results;
DROP TABLE IF EXISTS activity_logs;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS system_settings;
DROP TABLE IF EXISTS file_uploads;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS anti_cheating_events;
DROP TABLE IF EXISTS attempt_web_submissions;
DROP TABLE IF EXISTS attempt_sql_submissions;
DROP TABLE IF EXISTS attempt_code_submissions;
DROP TABLE IF EXISTS attempt_mcq_answers;
DROP TABLE IF EXISTS exam_attempts;
DROP TABLE IF EXISTS exam_questions;
DROP TABLE IF EXISTS exam_sections;
DROP TABLE IF EXISTS exams;
DROP TABLE IF EXISTS question_versions;
DROP TABLE IF EXISTS web_metadata;
DROP TABLE IF EXISTS sql_metadata;
DROP TABLE IF EXISTS coding_metadata;
DROP TABLE IF EXISTS question_test_cases;
DROP TABLE IF EXISTS question_constraints;
DROP TABLE IF EXISTS question_examples;
DROP TABLE IF EXISTS question_tags;
DROP TABLE IF EXISTS question_options;
DROP TABLE IF EXISTS questions;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- 1. USERS & SAAS TENANT IDENTITY
CREATE TABLE users (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    name                VARCHAR(150)    NOT NULL,
    email               VARCHAR(200)    NOT NULL,
    password            VARCHAR(255)    NOT NULL,
    role                ENUM('ROLE_SUPERADMIN','ROLE_FACULTY','ROLE_STUDENT') NOT NULL,
    status              ENUM('ACTIVE','INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    must_change_password TINYINT(1)     NOT NULL DEFAULT 1,
    can_edit_profile    TINYINT(1)      NOT NULL DEFAULT 0,
    phone               VARCHAR(20)     NULL,
    roll                VARCHAR(50)     NULL,
    branch              VARCHAR(100)    NULL,
    year                VARCHAR(20)     NULL,
    dept                VARCHAR(100)    NULL,
    subject             VARCHAR(100)    NULL,
    institute           VARCHAR(200)    NULL,
    created_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    KEY idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. QUESTIONS (normalized: options, tags, examples, constraints, test cases, type-specific metadata in separate tables)
CREATE TABLE questions (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    type                ENUM('MCQ','CODING','SQL','WEBDEV') NOT NULL,
    topic               VARCHAR(150)    NOT NULL,
    difficulty          ENUM('Easy','Medium','Hard') NOT NULL DEFAULT 'Easy',
    marks               INT             NOT NULL DEFAULT 2,
    question_text       TEXT            NULL,
    created_by          BIGINT          NULL,
    created_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_questions_type (type),
    KEY idx_questions_topic (topic),
    KEY idx_questions_created_by (created_by),
    CONSTRAINT fk_questions_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. QUESTION_OPTIONS (MCQ options — one row per option)
CREATE TABLE question_options (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    question_id         BIGINT          NOT NULL,
    option_text         TEXT            NOT NULL,
    display_order       INT             NOT NULL DEFAULT 0,
    is_correct          TINYINT(1)      NOT NULL DEFAULT 0,
    explanation         TEXT            NULL,
    feedback            TEXT            NULL,
    PRIMARY KEY (id),
    KEY idx_qopt_question (question_id),
    CONSTRAINT fk_qopt_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. QUESTION_TAGS
CREATE TABLE question_tags (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    question_id         BIGINT          NOT NULL,
    tag                 VARCHAR(100)    NOT NULL,
    PRIMARY KEY (id),
    KEY idx_qtags_question (question_id),
    CONSTRAINT fk_qtags_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. QUESTION_EXAMPLES (Coding: sample input/output pairs)
CREATE TABLE question_examples (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    question_id         BIGINT          NOT NULL,
    input_text          TEXT            NOT NULL,
    expected_output     TEXT            NOT NULL,
    sort_order          INT             NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_qex_question (question_id),
    CONSTRAINT fk_qex_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. QUESTION_CONSTRAINTS (Coding: constraint strings)
CREATE TABLE question_constraints (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    question_id         BIGINT          NOT NULL,
    constraint_text     VARCHAR(500)    NOT NULL,
    sort_order          INT             NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_qcon_question (question_id),
    CONSTRAINT fk_qcon_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. QUESTION_TEST_CASES (Coding: automated test cases)
CREATE TABLE question_test_cases (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    question_id         BIGINT          NOT NULL,
    input_text          TEXT            NOT NULL,
    expected_output     TEXT            NOT NULL,
    is_hidden           TINYINT(1)      NOT NULL DEFAULT 0,
    weight              DECIMAL(5,2)    NOT NULL DEFAULT 1.00,
    sort_order          INT             NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_qtc_question (question_id),
    CONSTRAINT fk_qtc_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. CODING_METADATA (Coding-specific configuration)
CREATE TABLE coding_metadata (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    question_id         BIGINT          NOT NULL,
    language            VARCHAR(50)     NOT NULL,
    starter_code        TEXT            NULL,
    time_limit_ms       INT             NOT NULL DEFAULT 5000,
    memory_limit_mb     INT             NOT NULL DEFAULT 256,
    allowed_libraries   TEXT            NULL,
    compile_command     TEXT            NULL,
    run_command         TEXT            NULL,
    judge0_language_id  INT             NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_coding_question (question_id),
    CONSTRAINT fk_coding_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. SQL_METADATA (SQL-specific configuration)
CREATE TABLE sql_metadata (
    id                      BIGINT      NOT NULL AUTO_INCREMENT,
    question_id             BIGINT      NOT NULL,
    schema_definition       TEXT        NULL,
    seed_data_sql           TEXT        NULL,
    expected_output_json    TEXT        NULL,
    restricted_statements   TEXT        NULL,
    query_timeout_seconds   INT         NOT NULL DEFAULT 30,
    max_rows_returned       INT         NOT NULL DEFAULT 100,
    PRIMARY KEY (id),
    UNIQUE KEY uq_sql_question (question_id),
    CONSTRAINT fk_sql_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. WEB_METADATA (Web development-specific configuration)
CREATE TABLE web_metadata (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    question_id         BIGINT          NOT NULL,
    starter_html        TEXT            NULL,
    starter_css         TEXT            NULL,
    starter_js          TEXT            NULL,
    evaluation_type     VARCHAR(50)     NOT NULL DEFAULT 'manual',
    rubric_json         TEXT            NULL,
    preview_url         TEXT            NULL,
    max_file_size_bytes BIGINT          NULL,
    allowed_file_types  TEXT            NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_web_question (question_id),
    CONSTRAINT fk_web_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. QUESTION_VERSIONS (immutable snapshots for versioning)
CREATE TABLE question_versions (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    question_id         BIGINT          NOT NULL,
    version_number      INT             NOT NULL,
    created_by          BIGINT          NOT NULL,
    created_by_name     VARCHAR(150)    NOT NULL,
    snapshot            TEXT            NULL,
    created_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_qver_question (question_id),
    CONSTRAINT fk_qver_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. EXAMS
CREATE TABLE exams (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    title               VARCHAR(300)    NOT NULL,
    description         TEXT            NULL,
    mode                ENUM('mcq','coding','sql','webdev','both','all') NOT NULL DEFAULT 'mcq',
    duration_minutes    INT             NOT NULL DEFAULT 75,
    start_time          TIMESTAMP       NULL,
    end_time            TIMESTAMP       NULL,
    instructions        TEXT            NULL,
    show_result         TINYINT(1)      NOT NULL DEFAULT 1,
    show_certificate    TINYINT(1)      NOT NULL DEFAULT 0,
    is_final_exam       TINYINT(1)      NOT NULL DEFAULT 0,
    webcam_enabled      TINYINT(1)      NOT NULL DEFAULT 1,
    randomize_questions TINYINT(1)      NOT NULL DEFAULT 0,
    randomize_options   TINYINT(1)      NOT NULL DEFAULT 0,
    negative_marking    TINYINT(1)      NOT NULL DEFAULT 0,
    negative_mark_percent DECIMAL(5,2)  NOT NULL DEFAULT 0.00,
    passing_marks       DECIMAL(7,2)    NOT NULL DEFAULT 0.00,
    scheduled_at        TIMESTAMP       NULL,
    published_at        TIMESTAMP       NULL,
    completed_at        TIMESTAMP       NULL,
    archived_at         TIMESTAMP       NULL,
    clone_source_exam_id VARCHAR(50)    NULL,
    status              ENUM('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED','PUBLISHED','LIVE','COMPLETED','ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    created_by          BIGINT          NOT NULL,
    reviewed_by         BIGINT          NULL,
    approved_at         TIMESTAMP       NULL,
    reject_reason       TEXT            NULL,
    created_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_exams_status (status),
    KEY idx_exams_created_by (created_by),
    KEY idx_exams_reviewed_by (reviewed_by),
    CONSTRAINT fk_exams_creator  FOREIGN KEY (created_by)  REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_exams_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL  ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. EXAM_SECTIONS
CREATE TABLE exam_sections (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    exam_id             BIGINT          NOT NULL,
    name                VARCHAR(200)    NOT NULL,
    description         TEXT            NULL,
    sort_order          INT             NOT NULL DEFAULT 0,
    is_mandatory        TINYINT(1)      NOT NULL DEFAULT 0,
    passing_marks       DECIMAL(7,2)    NULL,
    PRIMARY KEY (id),
    KEY idx_es_exam (exam_id),
    CONSTRAINT fk_es_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. EXAM_QUESTIONS (junction with marks override, section, order)
CREATE TABLE exam_questions (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    exam_id             BIGINT          NOT NULL,
    section_id          BIGINT          NULL,
    question_id         BIGINT          NOT NULL,
    sort_order          INT             NOT NULL DEFAULT 0,
    marks_override      DECIMAL(7,2)    NULL,
    is_mandatory        TINYINT(1)      NOT NULL DEFAULT 0,
    is_optional         TINYINT(1)      NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_eq_exam (exam_id),
    KEY idx_eq_section (section_id),
    KEY idx_eq_question (question_id),
    CONSTRAINT fk_eq_exam     FOREIGN KEY (exam_id)     REFERENCES exams(id)     ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_eq_section FOREIGN KEY (section_id)  REFERENCES exam_sections(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_eq_question FOREIGN KEY (question_id) REFERENCES questions(id)  ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. EXAM_ATTEMPTS (proper attempt tracking with status)
CREATE TABLE exam_attempts (
    id                      BIGINT      NOT NULL AUTO_INCREMENT,
    exam_id                 BIGINT      NOT NULL,
    student_id              BIGINT      NOT NULL,
    status                  ENUM('IN_PROGRESS','AUTO_SAVED','RESUMED','SUBMITTED','AUTO_SUBMITTED','TIME_EXPIRED','LOCKED','ABANDONED','RECOVERED') NOT NULL DEFAULT 'IN_PROGRESS',
    started_at              TIMESTAMP   NOT NULL,
    submitted_at            TIMESTAMP   NULL,
    auto_saved_at           TIMESTAMP   NULL,
    last_activity_at        TIMESTAMP   NULL,
    time_used_seconds       INT         NOT NULL DEFAULT 0,
    time_remaining_seconds  INT         NULL,
    tab_switch_count        INT         NOT NULL DEFAULT 0,
    fullscreen_exit_count   INT         NOT NULL DEFAULT 0,
    copy_paste_count        INT         NOT NULL DEFAULT 0,
    right_click_count       INT         NOT NULL DEFAULT 0,
    dev_tools_open_count    INT         NOT NULL DEFAULT 0,
    keyboard_shortcut_count INT         NOT NULL DEFAULT 0,
    network_disconnect_count INT         NOT NULL DEFAULT 0,
    face_missing_count      INT         NOT NULL DEFAULT 0,
    webcam_failure_count    INT         NOT NULL DEFAULT 0,
    window_resize_count     INT         NOT NULL DEFAULT 0,
    suspicious_score        INT         NOT NULL DEFAULT 0,
    is_locked               TINYINT(1)  NOT NULL DEFAULT 0,
    lock_reason             TEXT        NULL,
    lock_expires_at         TIMESTAMP   NULL,
    attempt_number          INT         NOT NULL DEFAULT 1,
    submitted_answer_snapshot TEXT       NULL,
    created_at              TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_ea_exam (exam_id),
    KEY idx_ea_student (student_id),
    KEY idx_ea_status (status),
    CONSTRAINT fk_ea_exam    FOREIGN KEY (exam_id)    REFERENCES exams(id) ON DELETE CASCADE  ON UPDATE CASCADE,
    CONSTRAINT fk_ea_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 16. ATTEMPT_MCQ_ANSWERS (selected option_id, not index)
CREATE TABLE attempt_mcq_answers (
    id                  BIGINT      NOT NULL AUTO_INCREMENT,
    attempt_id          BIGINT      NOT NULL,
    question_id         BIGINT      NOT NULL,
    option_id           BIGINT      NULL,
    is_correct          TINYINT(1)  NULL,
    marks_obtained      DECIMAL(7,2) NULL,
    answered_at         TIMESTAMP   NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ama_attempt_question (attempt_id, question_id),
    KEY idx_ama_option (option_id),
    CONSTRAINT fk_ama_attempt  FOREIGN KEY (attempt_id)  REFERENCES exam_attempts(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_ama_question FOREIGN KEY (question_id) REFERENCES questions(id)     ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_ama_option   FOREIGN KEY (option_id)   REFERENCES question_options(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 17. ATTEMPT_CODE_SUBMISSIONS
CREATE TABLE attempt_code_submissions (
    id                  BIGINT          NOT NULL AUTO_INCREMENT,
    attempt_id          BIGINT          NOT NULL,
    question_id         BIGINT          NOT NULL,
    language            VARCHAR(50)     NOT NULL,
    source_code         TEXT            NOT NULL,
    is_submitted        TINYINT(1)      NOT NULL DEFAULT 0,
    language_id         INT             NULL,
    submitted_at        TIMESTAMP       NULL,
    compile_output      TEXT            NULL,
    runtime_output      TEXT            NULL,
    error_output        TEXT            NULL,
    execution_time_ms   INT             NULL,
    memory_used_mb      DECIMAL(10,2)   NULL,
    status              VARCHAR(50)     NULL,
    judge0_token        VARCHAR(255)    NULL,
    test_results_json   TEXT            NULL,
    score_obtained      DECIMAL(7,2)    NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_acs_attempt_question (attempt_id, question_id),
    KEY idx_acs_attempt (attempt_id),
    KEY idx_acs_question (question_id),
    CONSTRAINT fk_acs_attempt  FOREIGN KEY (attempt_id)  REFERENCES exam_attempts(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_acs_question FOREIGN KEY (question_id) REFERENCES questions(id)     ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 18. ATTEMPT_SQL_SUBMISSIONS
CREATE TABLE attempt_sql_submissions (
    id                  BIGINT      NOT NULL AUTO_INCREMENT,
    attempt_id          BIGINT      NOT NULL,
    question_id         BIGINT      NOT NULL,
    sql_query           TEXT        NOT NULL,
    is_submitted        TINYINT(1)  NOT NULL DEFAULT 0,
    submitted_at        TIMESTAMP   NULL,
    execution_time_ms   INT         NULL,
    rows_returned       INT         NULL,
    error_message       TEXT        NULL,
    is_timeout          TINYINT(1)  NOT NULL DEFAULT 0,
    is_restricted       TINYINT(1)  NOT NULL DEFAULT 0,
    score_obtained      DECIMAL(7,2) NULL,
    result_json         TEXT        NULL,
    PRIMARY KEY (id),
    KEY idx_ass_attempt (attempt_id),
    KEY idx_ass_question (question_id),
    CONSTRAINT fk_ass_attempt  FOREIGN KEY (attempt_id)  REFERENCES exam_attempts(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_ass_question FOREIGN KEY (question_id) REFERENCES questions(id)     ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 19. ATTEMPT_WEB_SUBMISSIONS
CREATE TABLE attempt_web_submissions (
    id                  BIGINT      NOT NULL AUTO_INCREMENT,
    attempt_id          BIGINT      NOT NULL,
    question_id         BIGINT      NOT NULL,
    html_content        TEXT        NULL,
    css_content         TEXT        NULL,
    js_content          TEXT        NULL,
    is_submitted        TINYINT(1)  NOT NULL DEFAULT 0,
    submitted_at        TIMESTAMP   NULL,
    files_json          TEXT        NULL,
    manual_marks        DECIMAL(7,2) NULL,
    max_marks           DECIMAL(7,2) NULL,
    feedback            TEXT        NULL,
    reviewed_by         BIGINT      NULL,
    reviewed_at         TIMESTAMP   NULL,
    review_status       VARCHAR(50) NULL,
    PRIMARY KEY (id),
    KEY idx_aws_attempt (attempt_id),
    KEY idx_aws_question (question_id),
    CONSTRAINT fk_aws_attempt  FOREIGN KEY (attempt_id)  REFERENCES exam_attempts(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_aws_question FOREIGN KEY (question_id) REFERENCES questions(id)     ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 20. ANTI_CHEATING_EVENTS (complete proctoring event log)
CREATE TABLE anti_cheating_events (
    id                      BIGINT      NOT NULL AUTO_INCREMENT,
    attempt_id              BIGINT      NOT NULL,
    student_id              BIGINT      NOT NULL,
    exam_id                 BIGINT      NOT NULL,
    event_type              VARCHAR(100) NOT NULL,
    details                 TEXT        NULL,
    severity                INT         NOT NULL DEFAULT 0,
    suspicious_score_delta  INT         NOT NULL DEFAULT 0,
    page_url                VARCHAR(500) NULL,
    user_agent              VARCHAR(500) NULL,
    ip_address              VARCHAR(45)  NULL,
    logged_at               TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_ace_attempt (attempt_id),
    KEY idx_ace_exam (exam_id),
    KEY idx_ace_student (student_id),
    CONSTRAINT fk_ace_attempt FOREIGN KEY (attempt_id) REFERENCES exam_attempts(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_ace_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_ace_exam    FOREIGN KEY (exam_id)    REFERENCES exams(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 21. NOTIFICATIONS
CREATE TABLE notifications (
    id              BIGINT      NOT NULL AUTO_INCREMENT,
    user_id         BIGINT      NOT NULL,
    type            VARCHAR(100) NOT NULL,
    title           VARCHAR(300) NOT NULL,
    message         TEXT        NULL,
    is_read         TINYINT(1)  NOT NULL DEFAULT 0,
    reference_type  VARCHAR(100) NULL,
    reference_id    BIGINT      NULL,
    created_at      TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_notif_user (user_id),
    KEY idx_notif_unread (user_id, is_read),
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 22. FILE_UPLOADS
CREATE TABLE file_uploads (
    id                  BIGINT      NOT NULL AUTO_INCREMENT,
    uploaded_by         BIGINT      NOT NULL,
    file_name           VARCHAR(255) NOT NULL,
    original_file_name  VARCHAR(255) NOT NULL,
    file_type           VARCHAR(100) NOT NULL,
    file_size           BIGINT      NOT NULL,
    file_path           VARCHAR(500) NOT NULL,
    upload_category     VARCHAR(100) NULL,
    metadata            TEXT        NULL,
    created_at          TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_fu_user (uploaded_by),
    KEY idx_fu_category (upload_category),
    CONSTRAINT fk_fu_user FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 23. SYSTEM_SETTINGS
CREATE TABLE system_settings (
    id              BIGINT      NOT NULL AUTO_INCREMENT,
    setting_key     VARCHAR(200) NOT NULL,
    setting_value   TEXT        NOT NULL,
    description     TEXT        NULL,
    setting_type    VARCHAR(50) NOT NULL DEFAULT 'STRING',
    updated_by      BIGINT      NULL,
    updated_at      TIMESTAMP   NULL,
    created_at      TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_settings_key (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 24. AUDIT_LOGS (existing — kept for compatibility)
CREATE TABLE audit_logs (
    id              BIGINT      NOT NULL AUTO_INCREMENT,
    performed_by    BIGINT      NULL,
    performed_by_name VARCHAR(150) NULL,
    action          VARCHAR(100) NOT NULL,
    entity          VARCHAR(100) NOT NULL,
    entity_id       BIGINT      NULL,
    old_value       TEXT        NULL,
    new_value       TEXT        NULL,
    ip_address      VARCHAR(45)  NULL,
    timestamp       TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_al_timestamp (timestamp)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 25. ACTIVITY_LOGS (existing — kept for compatibility)
CREATE TABLE activity_logs (
    id              BIGINT      NOT NULL AUTO_INCREMENT,
    student_id      BIGINT      NOT NULL,
    exam_id         BIGINT      NOT NULL,
    event_type      VARCHAR(50) NOT NULL,
    detail          TEXT        NULL,
    logged_at       TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_al_student_exam (student_id, exam_id),
    CONSTRAINT fk_al_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_al_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 26. EXAM_RESULTS (existing — kept for compatibility)
CREATE TABLE exam_results (
    id                  BIGINT      NOT NULL AUTO_INCREMENT,
    exam_id             BIGINT      NOT NULL,
    student_id          BIGINT      NOT NULL,
    exam_title          VARCHAR(300) NULL,
    mode                VARCHAR(50)  NULL,
    show_result         TINYINT(1)   NOT NULL DEFAULT 1,
    is_final_exam       TINYINT(1)   NOT NULL DEFAULT 0,
    mcq_score           INT          NOT NULL DEFAULT 0,
    coding_score        INT          NOT NULL DEFAULT 0,
    sql_score           INT          NOT NULL DEFAULT 0,
    web_score           INT          NOT NULL DEFAULT 0,
    total_score         INT          NOT NULL DEFAULT 0,
    max_score           INT          NOT NULL DEFAULT 0,
    percentage          DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    grade               VARCHAR(5)   NOT NULL DEFAULT 'F',
    passed              TINYINT(1)   NOT NULL DEFAULT 0,
    submit_reason       VARCHAR(20)  NULL,
    tab_switch_count    INT          NOT NULL DEFAULT 0,
    face_violations     TEXT         NULL,
    time_used_seconds   INT          NOT NULL DEFAULT 0,
    not_attempted       TINYINT(1)   NOT NULL DEFAULT 0,
    mcq_answers_snapshot TEXT        NULL,
    reviews_snapshot    TEXT         NULL,
    answer_snapshot     LONGTEXT     NULL,
    question_times_snapshot TEXT      NULL,
    certificate_issued  TINYINT(1)   NOT NULL DEFAULT 0,
    cert_id             VARCHAR(50)  NULL,
    cert_issued_date    TIMESTAMP    NULL,
    submitted_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_er_exam (exam_id),
    KEY idx_er_student (student_id),
    KEY idx_er_cert (cert_id),
    CONSTRAINT fk_er_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_er_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 27. CERTIFICATES (existing — kept for compatibility)
CREATE TABLE certificates (
    id              BIGINT          NOT NULL AUTO_INCREMENT,
    cert_id         VARCHAR(50)     NOT NULL,
    attempt_id      BIGINT          NOT NULL,
    student_id      BIGINT          NOT NULL,
    exam_id         BIGINT          NOT NULL,
    student_name    VARCHAR(150)    NOT NULL,
    exam_title      VARCHAR(300)    NOT NULL,
    percentage      DECIMAL(5,2)    NOT NULL,
    grade           VARCHAR(5)      NOT NULL,
    issued_by       BIGINT          NOT NULL,
    issued_at       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_cert_id (cert_id),
    UNIQUE KEY uq_cert_attempt (attempt_id),
    KEY idx_cert_student (student_id),
    KEY idx_cert_exam (exam_id),
    CONSTRAINT fk_cert_attempt  FOREIGN KEY (attempt_id) REFERENCES exam_results(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_cert_student  FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_cert_exam     FOREIGN KEY (exam_id)    REFERENCES exams(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_cert_issuer   FOREIGN KEY (issued_by)  REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 28. REFRESH_TOKENS (existing — kept for compatibility)
CREATE TABLE refresh_tokens (
    id          BIGINT      NOT NULL AUTO_INCREMENT,
    user_id     BIGINT      NOT NULL,
    token       VARCHAR(128) NOT NULL,
    expires_at  TIMESTAMP   NOT NULL,
    revoked     TINYINT(1)  NOT NULL DEFAULT 0,
    created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_rt_token (token),
    KEY idx_rt_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 29. USER_SESSIONS (existing — kept for compatibility)
CREATE TABLE user_sessions (
    id          BIGINT      NOT NULL AUTO_INCREMENT,
    user_id     BIGINT      NOT NULL,
    session_id  VARCHAR(64)  NOT NULL,
    device_info VARCHAR(255) NULL,
    ip_address  VARCHAR(45)  NULL,
    created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_activity TIMESTAMP NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_us_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 30. WEBCAM_SNAPSHOTS (existing — kept for compatibility)
CREATE TABLE webcam_snapshots (
    id          BIGINT      NOT NULL AUTO_INCREMENT,
    student_id  BIGINT      NOT NULL,
    exam_id     BIGINT      NOT NULL,
    file_path   VARCHAR(500) NOT NULL,
    face_status VARCHAR(20)  NULL,
    captured_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_ws_student_exam (student_id, exam_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 31. PLAGIARISM_RUNS (Phase 2 — tracks JPlag analysis jobs per exam/question)
CREATE TABLE plagiarism_runs (
    id                          BIGINT      NOT NULL AUTO_INCREMENT,
    exam_id                     BIGINT      NOT NULL,
    question_id                 BIGINT      NULL,
    triggered_by                BIGINT      NOT NULL,
    status                      ENUM('PENDING','RUNNING','COMPLETED','FAILED') NOT NULL DEFAULT 'PENDING',
    min_token_match             INT         NOT NULL DEFAULT 9,
    threshold_high              DOUBLE      NOT NULL DEFAULT 70.0,
    threshold_moderate          DOUBLE      NOT NULL DEFAULT 40.0,
    total_submissions_analyzed  INT         NOT NULL DEFAULT 0,
    total_pairs_compared        INT         NOT NULL DEFAULT 0,
    flagged_pairs_count         INT         NOT NULL DEFAULT 0,
    skipped_summary_json        TEXT        NULL,
    error_message               TEXT        NULL,
    started_at                  TIMESTAMP   NULL,
    completed_at                TIMESTAMP   NULL,
    created_at                  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_pr_exam_created (exam_id, created_at),
    KEY idx_pr_question (question_id),
    KEY idx_pr_triggered_by (triggered_by),
    KEY idx_pr_status (status),
    CONSTRAINT fk_pr_exam         FOREIGN KEY (exam_id)      REFERENCES exams(id)     ON DELETE CASCADE  ON UPDATE CASCADE,
    CONSTRAINT fk_pr_question     FOREIGN KEY (question_id)  REFERENCES questions(id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_pr_triggered_by FOREIGN KEY (triggered_by) REFERENCES users(id)     ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_pr_min_token   CHECK (min_token_match >= 1),
    CONSTRAINT chk_pr_thresholds  CHECK (threshold_moderate >= 0.0 AND threshold_high >= threshold_moderate AND threshold_high <= 100.0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 32. PLAGIARISM_COMPARISONS (Phase 2 — pairwise similarity results linked to canonical submissions)
CREATE TABLE plagiarism_comparisons (
    id                  BIGINT      NOT NULL AUTO_INCREMENT,
    run_id              BIGINT      NOT NULL,
    question_id         BIGINT      NOT NULL,
    language            VARCHAR(32) NOT NULL,
    submission_a_id     BIGINT      NOT NULL,
    submission_b_id     BIGINT      NOT NULL,
    student_a_id        BIGINT      NOT NULL,
    student_b_id        BIGINT      NOT NULL,
    avg_similarity      DOUBLE      NOT NULL,
    max_similarity      DOUBLE      NOT NULL,
    min_similarity      DOUBLE      NOT NULL,
    severity            ENUM('LOW','MODERATE','HIGH') NOT NULL,
    matched_tokens      INT         NOT NULL DEFAULT 0,
    matches_json        LONGTEXT    NULL,
    review_status       ENUM('UNREVIEWED','CONFIRMED_PLAGIARISM','FALSE_POSITIVE','NEEDS_DISCUSSION') NOT NULL DEFAULT 'UNREVIEWED',
    review_note         TEXT        NULL,
    reviewed_by         BIGINT      NULL,
    reviewed_at         TIMESTAMP   NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_pc_run_pair (run_id, submission_a_id, submission_b_id),
    KEY idx_pc_run_avg_sim (run_id, avg_similarity),
    KEY idx_pc_run_q_severity (run_id, question_id, severity),
    KEY idx_pc_submission_a (submission_a_id),
    KEY idx_pc_submission_b (submission_b_id),
    KEY idx_pc_student_a (student_a_id),
    KEY idx_pc_student_b (student_b_id),
    KEY idx_pc_review_status (review_status),
    CONSTRAINT fk_pc_run          FOREIGN KEY (run_id)          REFERENCES plagiarism_runs(id)          ON DELETE CASCADE  ON UPDATE CASCADE,
    CONSTRAINT fk_pc_question     FOREIGN KEY (question_id)     REFERENCES questions(id)                ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_pc_submission_a FOREIGN KEY (submission_a_id) REFERENCES attempt_code_submissions(id) ON DELETE CASCADE  ON UPDATE CASCADE,
    CONSTRAINT fk_pc_submission_b FOREIGN KEY (submission_b_id) REFERENCES attempt_code_submissions(id) ON DELETE CASCADE  ON UPDATE CASCADE,
    CONSTRAINT fk_pc_student_a    FOREIGN KEY (student_a_id)    REFERENCES users(id)                    ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_pc_student_b    FOREIGN KEY (student_b_id)    REFERENCES users(id)                    ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_pc_reviewed_by  FOREIGN KEY (reviewed_by)     REFERENCES users(id)                    ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT chk_pc_diff_sub    CHECK (submission_a_id <> submission_b_id),
    CONSTRAINT chk_pc_diff_stu    CHECK (student_a_id <> student_b_id),
    CONSTRAINT chk_pc_sim_bounds  CHECK (avg_similarity >= 0.0 AND avg_similarity <= 100.0 AND max_similarity >= 0.0 AND max_similarity <= 100.0 AND min_similarity >= 0.0 AND min_similarity <= 100.0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Phase 4: Hybrid Adaptive Assessment Engine (additive-only schema foundation)
-- ---------------------------------------------------------------------------

ALTER TABLE exams
    ADD COLUMN adaptive_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN adaptive_target_count  INT     NULL,
    ADD COLUMN adaptive_config_json   TEXT    NULL;

CREATE TABLE adaptive_sessions (
    id                          BIGINT      NOT NULL AUTO_INCREMENT,
    exam_id                     BIGINT      NOT NULL,
    attempt_id                  BIGINT      NOT NULL,
    student_id                  BIGINT      NOT NULL,
    status                      ENUM('IN_PROGRESS','COMPLETED','AUTO_SUBMITTED','TIME_EXPIRED','LOCKED') NOT NULL DEFAULT 'IN_PROGRESS',
    current_question_id         BIGINT      NULL,
    current_question_served_at  TIMESTAMP   NULL,
    current_theta               DOUBLE      NOT NULL DEFAULT 0.0,
    current_theta_se            DOUBLE      NOT NULL DEFAULT 1.0,
    topic_theta_json            TEXT        NULL,
    model_type                  ENUM('IRT_ONLINE','LOGISTIC_REGRESSION') NOT NULL DEFAULT 'IRT_ONLINE',
    questions_served            INT         NOT NULL DEFAULT 0,
    target_count                INT         NOT NULL,
    started_at                  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at                TIMESTAMP   NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_as_attempt (attempt_id),
    KEY idx_as_exam_status (exam_id, status),
    KEY idx_as_student_started (student_id, started_at),
    KEY idx_as_exam_student (exam_id, student_id),
    CONSTRAINT fk_as_exam             FOREIGN KEY (exam_id)             REFERENCES exams(id)         ON DELETE CASCADE  ON UPDATE CASCADE,
    CONSTRAINT fk_as_attempt          FOREIGN KEY (attempt_id)          REFERENCES exam_attempts(id) ON DELETE CASCADE  ON UPDATE CASCADE,
    CONSTRAINT fk_as_student          FOREIGN KEY (student_id)          REFERENCES users(id)         ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_as_current_question FOREIGN KEY (current_question_id) REFERENCES questions(id)     ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT chk_as_counts          CHECK (questions_served >= 0 AND target_count > 0),
    CONSTRAINT chk_as_theta_se        CHECK (current_theta_se >= 0.0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE adaptive_responses (
    id                     BIGINT       NOT NULL AUTO_INCREMENT,
    session_id             BIGINT       NOT NULL,
    question_id            BIGINT       NOT NULL,
    sequence_number        INT          NOT NULL,
    selected_option_index  INT          NULL,
    is_correct             BOOLEAN      NULL,
    score_ratio            DOUBLE       NULL,
    marks_earned           DOUBLE       NULL,
    max_marks              DOUBLE       NOT NULL,
    response_time_seconds  INT          NULL,
    theta_before           DOUBLE       NOT NULL,
    theta_after            DOUBLE       NULL,
    predicted_p_correct    DOUBLE       NULL,
    item_difficulty        VARCHAR(16)  NULL,
    item_b                 DOUBLE       NULL,
    topic                  VARCHAR(120) NULL,
    selection_reason       VARCHAR(255) NULL,
    served_at              TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    answered_at            TIMESTAMP    NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ar_session_question (session_id, question_id),
    UNIQUE KEY uq_ar_session_sequence (session_id, sequence_number),
    KEY idx_ar_session_seq (session_id, sequence_number),
    KEY idx_ar_question (question_id),
    KEY idx_ar_topic_diff (topic, item_difficulty),
    CONSTRAINT fk_ar_session  FOREIGN KEY (session_id)  REFERENCES adaptive_sessions(id) ON DELETE CASCADE  ON UPDATE CASCADE,
    CONSTRAINT fk_ar_question FOREIGN KEY (question_id) REFERENCES questions(id)         ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_ar_seq     CHECK (sequence_number > 0),
    CONSTRAINT chk_ar_prob    CHECK (predicted_p_correct IS NULL OR (predicted_p_correct >= 0.0 AND predicted_p_correct <= 1.0)),
    CONSTRAINT chk_ar_ratio   CHECK (score_ratio IS NULL OR (score_ratio >= 0.0 AND score_ratio <= 1.0)),
    CONSTRAINT chk_ar_time    CHECK (response_time_seconds IS NULL OR response_time_seconds >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE adaptive_model_snapshots (
    id                      BIGINT      NOT NULL AUTO_INCREMENT,
    model_type              ENUM('IRT_ONLINE','LOGISTIC_REGRESSION') NOT NULL,
    version                 INT         NOT NULL,
    feature_schema_version  VARCHAR(32) NOT NULL,
    weights_json            TEXT        NOT NULL,
    training_rows           INT         NOT NULL,
    distinct_students       INT         NOT NULL,
    distinct_questions      INT         NOT NULL,
    val_log_loss            DOUBLE      NULL,
    val_brier               DOUBLE      NULL,
    val_auc                 DOUBLE      NULL,
    is_active               BOOLEAN     NOT NULL DEFAULT FALSE,
    trained_at              TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    trained_by              BIGINT      NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ams_type_version (model_type, version),
    KEY idx_ams_active (model_type, is_active),
    KEY idx_ams_trained_at (trained_at),
    CONSTRAINT fk_ams_trained_by FOREIGN KEY (trained_by) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT chk_ams_counts    CHECK (training_rows >= 0 AND distinct_students >= 0 AND distinct_questions >= 0),
    CONSTRAINT chk_ams_auc       CHECK (val_auc IS NULL OR (val_auc >= 0.0 AND val_auc <= 1.0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
package com.testnexus.service;

import de.jplag.JPlag;
import de.jplag.JPlagComparison;
import de.jplag.JPlagResult;
import de.jplag.Language;
import de.jplag.Match;
import de.jplag.Submission;
import de.jplag.Token;
import de.jplag.cpp.CPPLanguage;
import de.jplag.exceptions.BasecodeException;
import de.jplag.exceptions.ExitException;
import de.jplag.java.JavaLanguage;
import de.jplag.javascript.JavaScriptLanguage;
import de.jplag.options.JPlagOptions;
import de.jplag.options.SimilarityMetric;
import de.jplag.python3.PythonLanguage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;
import java.util.stream.Stream;

/**
 * Standalone wrapper around JPlag 6.2.0 for pairwise similarity analysis of a
 * single (question, language) submission bucket.
 *
 * <p>Each invocation creates an isolated temporary workspace using only numeric
 * submission IDs (never student names or emails) and deletes all temporary files
 * unconditionally in a {@code finally} block. Student source code is never
 * modified or logged.
 */
@Service
public class JPlagEngineService {
    private static final Logger log = LoggerFactory.getLogger(JPlagEngineService.class);
    private static final String WORKSPACE_PREFIX = "assessiq-jplag-";
    private static final String SUBMISSIONS_DIR_NAME = "submissions";
    private static final String BASECODE_DIR_NAME = "basecode";

    private static final Map<String, LanguageSpec> SUPPORTED_LANGUAGES = Map.of(
        "java", new LanguageSpec("java", ".java", "Solution.java", JavaLanguage::new),
        "python", new LanguageSpec("python", ".py", "solution.py", PythonLanguage::new),
        "cpp", new LanguageSpec("cpp", ".cpp", "solution.cpp", CPPLanguage::new),
        "javascript", new LanguageSpec("javascript", ".js", "solution.js", JavaScriptLanguage::new)
    );

    private final Path tempBaseDir;

    public JPlagEngineService() {
        this(null);
    }

    /**
     * Package-private constructor allowing tests to direct temporary workspaces
     * into an isolated test directory to verify cleanup.
     */
    JPlagEngineService(Path tempBaseDir) {
        this.tempBaseDir = tempBaseDir;
    }

    // ---------- Public API types ----------

    public record SubmissionInput(Long submissionId, Long studentId, String sourceCode) {}

    public record StarterCodeInput(String language, String sourceCode) {}

    public record LanguageSpec(String normalizedLanguage, String fileExtension, String sourceFileName, Supplier<Language> factory) {}

    public record MatchRange(int startLineA, int endLineA, int startLineB, int endLineB, int tokenLength) {}

    public record PairComparison(
        Long submissionAId,
        Long submissionBId,
        Long studentAId,
        Long studentBId,
        double avgSimilarity,
        double maxSimilarity,
        double minSimilarity,
        int matchedTokens,
        List<MatchRange> matches
    ) {}

    public enum BucketStatus {
        COMPLETED,
        SKIPPED_UNSUPPORTED_LANGUAGE,
        SKIPPED_INSUFFICIENT_SUBMISSIONS,
        FAILED
    }

    public record BucketResult(
        BucketStatus status,
        String language,
        boolean baseCodeApplied,
        int submissionsAnalyzed,
        int invalidSubmissionsCount,
        List<PairComparison> comparisons,
        String message
    ) {}

    // ---------- Language mapping ----------

    public String normalizeLanguage(String rawLanguage) {
        if (rawLanguage == null || rawLanguage.isBlank()) return "unknown";
        String cleaned = rawLanguage.trim().toLowerCase(Locale.ROOT);
        return switch (cleaned) {
            case "java" -> "java";
            case "python", "python3", "py" -> "python";
            case "cpp", "c++", "cc", "cxx" -> "cpp";
            case "javascript", "js", "node", "nodejs" -> "javascript";
            default -> cleaned;
        };
    }

    public Optional<LanguageSpec> resolveLanguage(String rawLanguage) {
        String normalized = normalizeLanguage(rawLanguage);
        return Optional.ofNullable(SUPPORTED_LANGUAGES.get(normalized));
    }

    public boolean isLanguageSupported(String rawLanguage) {
        return resolveLanguage(rawLanguage).isPresent();
    }

    // ---------- Analysis execution ----------

    /**
     * Runs JPlag 6.2.0 synchronously on a single-language bucket of submissions.
     *
     * @param rawLanguage    submission bucket language (e.g., "java", "python", "cpp", "javascript")
     * @param submissions    submissions to compare; blank entries and duplicate submission IDs are skipped
     * @param starterCode    optional starter code; excluded via base-code only when its language matches
     * @param minTokenMatch  optional minimum token match override; when null or &lt;= 0, uses language default
     * @return structured result suitable for persistence by {@code PlagiarismService}
     */
    public BucketResult analyzeBucket(String rawLanguage,
                                      List<SubmissionInput> submissions,
                                      StarterCodeInput starterCode,
                                      Integer minTokenMatch) {
        String normalizedLanguage = normalizeLanguage(rawLanguage);
        Optional<LanguageSpec> specOpt = resolveLanguage(normalizedLanguage);
        if (specOpt.isEmpty()) {
            return new BucketResult(
                BucketStatus.SKIPPED_UNSUPPORTED_LANGUAGE,
                normalizedLanguage,
                false,
                0,
                0,
                List.of(),
                "Unsupported language for JPlag analysis: " + normalizedLanguage
            );
        }

        Map<Long, SubmissionInput> validBySubmissionId = new LinkedHashMap<>();
        if (submissions != null) {
            for (SubmissionInput input : submissions) {
                if (input == null || input.submissionId() == null || input.submissionId() <= 0
                        || input.studentId() == null || input.studentId() <= 0) {
                    continue;
                }
                if (input.sourceCode() == null || input.sourceCode().isBlank()) {
                    continue;
                }
                validBySubmissionId.putIfAbsent(input.submissionId(), input);
            }
        }

        if (validBySubmissionId.size() < 2) {
            return new BucketResult(
                BucketStatus.SKIPPED_INSUFFICIENT_SUBMISSIONS,
                normalizedLanguage,
                false,
                validBySubmissionId.size(),
                0,
                List.of(),
                "At least 2 non-empty submissions are required for comparison"
            );
        }

        LanguageSpec spec = specOpt.get();
        Language language = spec.factory().get();
        int effectiveMinTokenMatch = (minTokenMatch != null && minTokenMatch > 0)
            ? minTokenMatch
            : language.minimumTokenMatch();

        boolean applyBaseCode = shouldApplyBaseCode(starterCode, normalizedLanguage);
        Path workspace = null;
        try {
            workspace = createWorkspaceDir();
            Path submissionsDir = Files.createDirectory(workspace.resolve(SUBMISSIONS_DIR_NAME));

            for (SubmissionInput input : validBySubmissionId.values()) {
                // Strictly numeric directory name: never include student names or emails.
                String safeDirName = String.valueOf(input.submissionId());
                Path studentDir = Files.createDirectory(submissionsDir.resolve(safeDirName));
                Files.writeString(studentDir.resolve(spec.sourceFileName()), input.sourceCode(), StandardCharsets.UTF_8);
            }

            Path baseCodeDir = null;
            if (applyBaseCode) {
                baseCodeDir = Files.createDirectory(workspace.resolve(BASECODE_DIR_NAME));
                Files.writeString(baseCodeDir.resolve(spec.sourceFileName()), starterCode.sourceCode(), StandardCharsets.UTF_8);
            }

            JPlagOptions options = buildOptions(language, submissionsDir, effectiveMinTokenMatch, baseCodeDir);

            JPlagResult result;
            String note = null;
            try {
                result = JPlag.run(options);
            } catch (BasecodeException bce) {
                // Short starter stubs (e.g., 2-line function signature) have fewer tokens than
                // minimumTokenMatch; retry cleanly without base-code exclusion instead of failing the bucket.
                log.info("Skipping base-code exclusion for language={}: {}", normalizedLanguage, bce.getMessage());
                applyBaseCode = false;
                note = "Starter code skipped: " + safeErrorMessage(bce);
                result = JPlag.run(buildOptions(language, submissionsDir, effectiveMinTokenMatch, null));
            }
            int invalidCount = result.getSubmissions().getInvalidSubmissions().size();
            List<PairComparison> comparisons = extractComparisons(result, validBySubmissionId);

            return new BucketResult(
                BucketStatus.COMPLETED,
                normalizedLanguage,
                applyBaseCode,
                validBySubmissionId.size(),
                invalidCount,
                comparisons,
                note
            );
        } catch (ExitException e) {
            log.warn("JPlag analysis exited for language={} submissions={}: {}",
                normalizedLanguage, validBySubmissionId.size(), e.getMessage());
            return new BucketResult(
                BucketStatus.FAILED,
                normalizedLanguage,
                applyBaseCode,
                validBySubmissionId.size(),
                0,
                List.of(),
                safeErrorMessage(e)
            );
        } catch (IOException | RuntimeException e) {
            log.error("JPlag workspace/execution error for language={} submissions={}: {}",
                normalizedLanguage, validBySubmissionId.size(), e.getMessage());
            return new BucketResult(
                BucketStatus.FAILED,
                normalizedLanguage,
                applyBaseCode,
                validBySubmissionId.size(),
                0,
                List.of(),
                safeErrorMessage(e)
            );
        } finally {
            deleteWorkspaceQuietly(workspace);
        }
    }

    // ---------- Internal helpers ----------

    private JPlagOptions buildOptions(Language language, Path submissionsDir, int minTokenMatch, Path baseCodeDir) {
        JPlagOptions options = new JPlagOptions(language, Set.of(submissionsDir.toFile()), Set.of())
            .withMinimumTokenMatch(minTokenMatch)
            .withSimilarityMetric(SimilarityMetric.AVG)
            .withSimilarityThreshold(0.0)
            .withMaximumNumberOfComparisons(JPlagOptions.SHOW_ALL_COMPARISONS);
        if (baseCodeDir != null) {
            options = options.withBaseCodeSubmissionDirectory(baseCodeDir.toFile());
        }
        return options;
    }

    boolean shouldApplyBaseCode(StarterCodeInput starterCode, String normalizedBucketLanguage) {
        if (starterCode == null || starterCode.sourceCode() == null || starterCode.sourceCode().isBlank()) {
            return false;
        }
        String starterLang = normalizeLanguage(starterCode.language());
        return normalizedBucketLanguage.equals(starterLang);
    }

    protected Path createWorkspaceDir() throws IOException {
        if (tempBaseDir != null) {
            Files.createDirectories(tempBaseDir);
            return Files.createTempDirectory(tempBaseDir, WORKSPACE_PREFIX);
        }
        return Files.createTempDirectory(WORKSPACE_PREFIX);
    }

    private List<PairComparison> extractComparisons(JPlagResult result, Map<Long, SubmissionInput> inputsById) {
        List<PairComparison> extracted = new ArrayList<>();
        for (JPlagComparison cmp : result.getAllComparisons()) {
            Submission first = cmp.firstSubmission();
            Submission second = cmp.secondSubmission();

            Long firstId = parseSubmissionId(first.getName());
            Long secondId = parseSubmissionId(second.getName());
            if (firstId == null || secondId == null || firstId.equals(secondId)) continue;

            SubmissionInput firstInput = inputsById.get(firstId);
            SubmissionInput secondInput = inputsById.get(secondId);
            if (firstInput == null || secondInput == null) continue;
            // Never emit self-comparisons for two submissions from the same student.
            if (firstInput.studentId().equals(secondInput.studentId())) continue;

            boolean swap = firstId > secondId;
            Submission subA = swap ? second : first;
            Submission subB = swap ? first : second;
            SubmissionInput inputA = swap ? secondInput : firstInput;
            SubmissionInput inputB = swap ? firstInput : secondInput;

            List<Token> tokensA = subA.getTokenList();
            List<Token> tokensB = subB.getTokenList();
            List<MatchRange> matchRanges = new ArrayList<>();
            for (Match m : cmp.matches()) {
                int startIdxA = swap ? m.startOfSecond() : m.startOfFirst();
                int endIdxA = swap ? m.endOfSecond() : m.endOfFirst();
                int startIdxB = swap ? m.startOfFirst() : m.startOfSecond();
                int endIdxB = swap ? m.endOfFirst() : m.endOfSecond();

                int[] linesA = resolveLineRange(tokensA, startIdxA, endIdxA);
                int[] linesB = resolveLineRange(tokensB, startIdxB, endIdxB);
                matchRanges.add(new MatchRange(linesA[0], linesA[1], linesB[0], linesB[1], m.minimumLength()));
            }

            extracted.add(new PairComparison(
                inputA.submissionId(),
                inputB.submissionId(),
                inputA.studentId(),
                inputB.studentId(),
                toPercentage(cmp.similarity()),
                toPercentage(cmp.maximalSimilarity()),
                toPercentage(Math.min(cmp.similarityOfFirst(), cmp.similarityOfSecond())),
                cmp.getNumberOfMatchedTokens(),
                matchRanges
            ));
        }

        extracted.sort(Comparator.comparingDouble(PairComparison::avgSimilarity).reversed()
            .thenComparing(PairComparison::submissionAId)
            .thenComparing(PairComparison::submissionBId));
        return extracted;
    }

    private int[] resolveLineRange(List<Token> tokens, int startIdx, int endIdx) {
        if (tokens == null || tokens.isEmpty() || startIdx < 0 || startIdx >= tokens.size()) {
            return new int[]{0, 0};
        }
        int clampedEnd = Math.min(Math.max(startIdx, endIdx), tokens.size() - 1);
        int startLine = readStartLine(tokens.get(startIdx));
        int endLine = readEndLine(tokens.get(clampedEnd));

        // Walk inward if a boundary token is a synthetic FILE_END token with NO_VALUE.
        for (int i = startIdx; startLine <= 0 && i <= clampedEnd; i++) {
            startLine = readStartLine(tokens.get(i));
        }
        for (int i = clampedEnd; endLine <= 0 && i >= startIdx; i--) {
            endLine = readEndLine(tokens.get(i));
        }
        if (startLine <= 0) startLine = Math.max(0, endLine);
        if (endLine < startLine) endLine = startLine;
        return new int[]{startLine, endLine};
    }

    private int readStartLine(Token token) {
        if (token == null) return 0;
        int start = token.getStartLine();
        return (start != Token.NO_VALUE && start > 0) ? start : 0;
    }

    private int readEndLine(Token token) {
        if (token == null) return 0;
        int end = token.getEndLine();
        if (end != Token.NO_VALUE && end > 0) return end;
        return readStartLine(token);
    }

    private Long parseSubmissionId(String dirName) {
        if (dirName == null || dirName.isBlank()) return null;
        try {
            return Long.parseLong(dirName.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private double toPercentage(double ratio) {
        if (Double.isNaN(ratio) || Double.isInfinite(ratio)) return 0.0;
        double clamped = Math.max(0.0, Math.min(1.0, ratio));
        return Math.round(clamped * 10000.0) / 100.0;
    }

    private String safeErrorMessage(Exception e) {
        String msg = e.getMessage();
        if (msg == null || msg.isBlank()) return e.getClass().getSimpleName();
        return msg.length() > 500 ? msg.substring(0, 500) : msg;
    }

    private void deleteWorkspaceQuietly(Path workspace) {
        if (workspace == null || !Files.exists(workspace)) return;
        deleteRecursively(workspace);
        // JPlag 6.2.0's FileUtils.openFileReader leaves an internal BufferedInputStream open;
        // on Windows NTFS, trigger Cleaner/GC release before retrying deletion.
        for (int attempt = 0; attempt < 5 && Files.exists(workspace); attempt++) {
            System.gc();
            try {
                Thread.sleep(25L * (attempt + 1));
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
                break;
            }
            deleteRecursively(workspace);
        }
        if (Files.exists(workspace)) {
            markDeleteOnExit(workspace);
            log.warn("JPlag temporary workspace could not be deleted immediately and was marked for deleteOnExit");
        }
    }

    private void deleteRecursively(Path root) {
        try (Stream<Path> walk = Files.walk(root)) {
            walk.sorted(Comparator.reverseOrder())
                .map(Path::toFile)
                .forEach(File::delete);
        } catch (IOException e) {
            log.warn("Failed to walk JPlag temporary workspace during cleanup: {}", e.getMessage());
        }
    }

    private void markDeleteOnExit(Path root) {
        try (Stream<Path> walk = Files.walk(root)) {
            walk.sorted(Comparator.reverseOrder())
                .map(Path::toFile)
                .forEach(File::deleteOnExit);
        } catch (IOException ignored) {
            // Best-effort fallback only
        }
    }
}

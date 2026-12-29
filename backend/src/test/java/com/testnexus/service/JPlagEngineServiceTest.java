package com.testnexus.service;

import com.testnexus.service.JPlagEngineService.BucketResult;
import com.testnexus.service.JPlagEngineService.BucketStatus;
import com.testnexus.service.JPlagEngineService.MatchRange;
import com.testnexus.service.JPlagEngineService.PairComparison;
import com.testnexus.service.JPlagEngineService.StarterCodeInput;
import com.testnexus.service.JPlagEngineService.SubmissionInput;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

class JPlagEngineServiceTest {

    @TempDir
    Path tempDir;

    private JPlagEngineService newService() {
        return new JPlagEngineService(tempDir);
    }

    private long countTempEntries() throws IOException {
        try (Stream<Path> s = Files.list(tempDir)) {
            return s.count();
        }
    }

    @Test
    void languageMappingSupportsRequiredLanguagesAndAliases() {
        JPlagEngineService service = newService();

        assertTrue(service.isLanguageSupported("java"));
        assertTrue(service.isLanguageSupported("JAVA"));
        assertTrue(service.isLanguageSupported("python"));
        assertTrue(service.isLanguageSupported("python3"));
        assertTrue(service.isLanguageSupported("py"));
        assertTrue(service.isLanguageSupported("cpp"));
        assertTrue(service.isLanguageSupported("c++"));
        assertTrue(service.isLanguageSupported("javascript"));
        assertTrue(service.isLanguageSupported("js"));

        assertEquals(".java", service.resolveLanguage("java").orElseThrow().fileExtension());
        assertEquals(".py", service.resolveLanguage("python3").orElseThrow().fileExtension());
        assertEquals(".cpp", service.resolveLanguage("c++").orElseThrow().fileExtension());
        assertEquals(".js", service.resolveLanguage("js").orElseThrow().fileExtension());

        assertFalse(service.isLanguageSupported("csharp"));
        assertFalse(service.isLanguageSupported("go"));
        assertFalse(service.isLanguageSupported("rust"));
        assertFalse(service.isLanguageSupported("sql"));
        assertFalse(service.isLanguageSupported(""));
        assertFalse(service.isLanguageSupported(null));
    }

    @Test
    void unsupportedLanguageIsSkippedWithoutCreatingWorkspace() throws IOException {
        JPlagEngineService service = newService();
        BucketResult result = service.analyzeBucket(
            "rust",
            List.of(
                new SubmissionInput(1L, 101L, "fn main() { println!(\"a\"); }"),
                new SubmissionInput(2L, 102L, "fn main() { println!(\"b\"); }")
            ),
            null,
            5
        );

        assertEquals(BucketStatus.SKIPPED_UNSUPPORTED_LANGUAGE, result.status());
        assertEquals("rust", result.language());
        assertTrue(result.comparisons().isEmpty());
        assertEquals(0, countTempEntries());
    }

    @Test
    void insufficientOrBlankSubmissionsAreSkippedCleanly() throws IOException {
        JPlagEngineService service = newService();

        BucketResult single = service.analyzeBucket(
            "python",
            List.of(
                new SubmissionInput(1L, 101L, "def solve(x):\n    return x + 1\n"),
                new SubmissionInput(2L, 102L, "   \n\t ")
            ),
            null,
            3
        );
        assertEquals(BucketStatus.SKIPPED_INSUFFICIENT_SUBMISSIONS, single.status());
        assertEquals(1, single.submissionsAnalyzed());
        assertTrue(single.comparisons().isEmpty());
        assertEquals(0, countTempEntries());

        BucketResult duplicateIds = service.analyzeBucket(
            "python",
            List.of(
                new SubmissionInput(1L, 101L, "def solve(x):\n    return x + 1\n"),
                new SubmissionInput(1L, 101L, "def solve(x):\n    return x + 1\n")
            ),
            null,
            3
        );
        assertEquals(BucketStatus.SKIPPED_INSUFFICIENT_SUBMISSIONS, duplicateIds.status());
        assertEquals(0, countTempEntries());
    }

    @Test
    void identicalPythonSubmissionsProduceFullSimilarityAndCanonicalPairOrder() throws IOException {
        String code = """
            def two_sum(nums, target):
                seen = {}
                for i, num in enumerate(nums):
                    complement = target - num
                    if complement in seen:
                        return [seen[complement], i]
                    seen[num] = i
                return []
            """;

        JPlagEngineService service = newService();
        // Deliberately pass submission IDs in reverse order (20 before 10).
        BucketResult result = service.analyzeBucket(
            "python",
            List.of(
                new SubmissionInput(20L, 202L, code),
                new SubmissionInput(10L, 101L, code)
            ),
            null,
            5
        );

        assertEquals(BucketStatus.COMPLETED, result.status(), result.message());
        assertEquals(2, result.submissionsAnalyzed());
        assertEquals(1, result.comparisons().size());
        assertFalse(result.baseCodeApplied());

        PairComparison cmp = result.comparisons().get(0);
        assertEquals(10L, cmp.submissionAId());
        assertEquals(20L, cmp.submissionBId());
        assertEquals(101L, cmp.studentAId());
        assertEquals(202L, cmp.studentBId());
        assertEquals(100.0, cmp.avgSimilarity(), 0.01);
        assertEquals(100.0, cmp.maxSimilarity(), 0.01);
        assertEquals(100.0, cmp.minSimilarity(), 0.01);
        assertTrue(cmp.matchedTokens() > 0);
        assertFalse(cmp.matches().isEmpty());

        MatchRange firstMatch = cmp.matches().get(0);
        assertTrue(firstMatch.startLineA() >= 1);
        assertTrue(firstMatch.endLineA() >= firstMatch.startLineA());
        assertTrue(firstMatch.startLineB() >= 1);
        assertTrue(firstMatch.endLineB() >= firstMatch.startLineB());
        assertTrue(firstMatch.tokenLength() > 0);

        assertEquals(0, countTempEntries());
    }

    @Test
    void renamedVariableJavaSubmissionsScoreMuchHigherThanDifferentSolutions() throws IOException {
        String javaOriginal = """
            public class Solution {
                public int sumPositive(int[] nums) {
                    int total = 0;
                    for (int i = 0; i < nums.length; i++) {
                        if (nums[i] > 0) {
                            total += nums[i];
                        }
                    }
                    return total;
                }
            }
            """;

        String javaRenamed = """
            public class Solution {
                public int sumPositive(int[] values) {
                    int acc = 0;
                    for (int idx = 0; idx < values.length; idx++) {
                        if (values[idx] > 0) {
                            acc += values[idx];
                        }
                    }
                    return acc;
                }
            }
            """;

        String javaDifferent = """
            import java.util.HashMap;
            import java.util.Map;

            public class Solution {
                public boolean isAnagram(String a, String b) {
                    if (a.length() != b.length()) return false;
                    Map<Character, Integer> freq = new HashMap<>();
                    for (char c : a.toCharArray()) freq.merge(c, 1, Integer::sum);
                    for (char c : b.toCharArray()) {
                        int next = freq.getOrDefault(c, 0) - 1;
                        if (next < 0) return false;
                        freq.put(c, next);
                    }
                    return true;
                }
            }
            """;

        JPlagEngineService service = newService();
        BucketResult result = service.analyzeBucket(
            "java",
            List.of(
                new SubmissionInput(1L, 101L, javaOriginal),
                new SubmissionInput(2L, 102L, javaRenamed),
                new SubmissionInput(3L, 103L, javaDifferent)
            ),
            null,
            5
        );

        assertEquals(BucketStatus.COMPLETED, result.status(), result.message());
        assertEquals(3, result.comparisons().size());

        PairComparison renamedPair = result.comparisons().stream()
            .filter(p -> p.submissionAId().equals(1L) && p.submissionBId().equals(2L))
            .findFirst().orElseThrow();
        PairComparison diffPair = result.comparisons().stream()
            .filter(p -> p.submissionAId().equals(1L) && p.submissionBId().equals(3L))
            .findFirst().orElseThrow();

        assertTrue(renamedPair.avgSimilarity() >= 80.0,
            "Expected renamed-variable Java pair to have high similarity, got " + renamedPair.avgSimilarity());
        assertTrue(diffPair.avgSimilarity() < renamedPair.avgSimilarity() - 40.0,
            "Expected different Java solution to score far lower than renamed pair: diff="
                + diffPair.avgSimilarity() + ", renamed=" + renamedPair.avgSimilarity());
        assertEquals(0, countTempEntries());
    }

    @Test
    void cppAndJavaScriptModulesAnalyzeSuccessfully() throws IOException {
        JPlagEngineService service = newService();

        String cppCode = """
            #include <vector>
            int maxVal(const std::vector<int>& nums) {
                int best = nums[0];
                for (size_t i = 1; i < nums.size(); ++i) {
                    if (nums[i] > best) best = nums[i];
                }
                return best;
            }
            """;
        BucketResult cppResult = service.analyzeBucket(
            "cpp",
            List.of(
                new SubmissionInput(11L, 211L, cppCode),
                new SubmissionInput(12L, 212L, cppCode)
            ),
            null,
            5
        );
        assertEquals(BucketStatus.COMPLETED, cppResult.status(), cppResult.message());
        assertEquals(1, cppResult.comparisons().size());
        assertEquals(100.0, cppResult.comparisons().get(0).avgSimilarity(), 0.01);

        String jsCode = """
            function findMax(nums) {
                let best = nums[0];
                for (let i = 1; i < nums.length; i++) {
                    if (nums[i] > best) {
                        best = nums[i];
                    }
                }
                return best;
            }
            """;
        BucketResult jsResult = service.analyzeBucket(
            "javascript",
            List.of(
                new SubmissionInput(21L, 221L, jsCode),
                new SubmissionInput(22L, 222L, jsCode)
            ),
            null,
            5
        );
        assertEquals(BucketStatus.COMPLETED, jsResult.status(), jsResult.message());
        assertEquals(1, jsResult.comparisons().size());
        assertEquals(100.0, jsResult.comparisons().get(0).avgSimilarity(), 0.01);
        assertEquals(0, countTempEntries());
    }

    @Test
    void starterCodeIsAppliedOnlyWhenLanguageMatches() throws IOException {
        String starter = """
            def solve(nums):
                result = 0
                for i in range(len(nums)):
                    if nums[i] % 2 == 0:
                        result += nums[i]
                    else:
                        result -= nums[i]
                return result
            """;
        String subA = starter + "\nprint(solve([1, 2, 3, 4]))\n";
        String subB = starter + "\nprint(len([x for x in [5, 6, 7] if x > 5]))\n";

        JPlagEngineService service = newService();

        BucketResult withoutBase = service.analyzeBucket(
            "python",
            List.of(
                new SubmissionInput(1L, 101L, subA),
                new SubmissionInput(2L, 102L, subB)
            ),
            new StarterCodeInput("java", starter),
            4
        );
        assertEquals(BucketStatus.COMPLETED, withoutBase.status(), withoutBase.message());
        assertFalse(withoutBase.baseCodeApplied());
        assertFalse(withoutBase.comparisons().isEmpty());

        BucketResult withBase = service.analyzeBucket(
            "python",
            List.of(
                new SubmissionInput(1L, 101L, subA),
                new SubmissionInput(2L, 102L, subB)
            ),
            new StarterCodeInput("python", starter),
            4
        );
        assertEquals(BucketStatus.COMPLETED, withBase.status(), withBase.message());
        assertTrue(withBase.baseCodeApplied());
        double simWithoutBase = withoutBase.comparisons().get(0).avgSimilarity();
        double simWithBase = withBase.comparisons().get(0).avgSimilarity();
        assertTrue(simWithBase < simWithoutBase,
            "Expected base-code exclusion to reduce similarity: withBase=" + simWithBase + ", withoutBase=" + simWithoutBase);
        assertEquals(0, countTempEntries());
    }

    @Test
    void sameStudentSubmissionsAreNeverComparedAgainstEachOther() throws IOException {
        String code = """
            def factorial(n):
                out = 1
                for i in range(2, n + 1):
                    out *= i
                return out
            """;
        JPlagEngineService service = newService();
        BucketResult result = service.analyzeBucket(
            "python",
            List.of(
                new SubmissionInput(1L, 500L, code),
                new SubmissionInput(2L, 500L, code)
            ),
            null,
            3
        );
        assertEquals(BucketStatus.COMPLETED, result.status(), result.message());
        assertTrue(result.comparisons().isEmpty());
        assertEquals(0, countTempEntries());
    }

    @Test
    void temporaryWorkspaceIsCleanedUpEvenWhenJPlagFails() throws IOException {
        JPlagEngineService service = newService();
        // Force JPlag ExitException by providing unparseable/empty-token submissions.
        BucketResult result = service.analyzeBucket(
            "java",
            List.of(
                new SubmissionInput(1L, 101L, "@@@ invalid java {{{{"),
                new SubmissionInput(2L, 102L, "### invalid java }}}}")
            ),
            null,
            5
        );
        assertTrue(result.status() == BucketStatus.FAILED || result.status() == BucketStatus.COMPLETED);
        assertEquals(0, countTempEntries(), "Temporary workspace must be deleted even after JPlag failure");
    }
}

package com.example.backend.system.reviewer.controller;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.physics.repository.SchemaVersionRepository;
import com.example.backend.system.reviewer.model.entity.SystemAiUsageAudit;
import com.example.backend.system.reviewer.repository.SystemAiUsageAuditRepository;
import com.example.backend.system.reviewer.service.TopicVersions;
import com.example.backend.system.school.service.AiQuotaService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Internal platform AI token reporting for reviewers (separate from school quotas), filterable by scope, month, provider, and model. */
@RestController
@RequestMapping("/api/reviewer/ai-usage")
@RequiredArgsConstructor
public class ReviewerAiUsageController {
    private final SystemAiUsageAuditRepository systemAudits;
    private final SchemaVersionRepository schemaVersions;
    private final AiQuotaService quotaService;
    private final CurrentUserService currentUser;

    public record MonthlyPoint(String month, long tokens, long calls) { }

    public record BucketStat(String key, String label, long tokens, long calls) { }

    public record RecentEntry(
            String id,
            String userName,
            String operation,
            String schemaId,
            String topicName,
            String schemaVersion,
            String schemaStatus,
            String provider,
            String modelName,
            long tokens,
            String usageMonth,
            Instant recordedAt
    ) { }

    public record OperationModelStat(
            String operation,
            String modelName,
            long avgTokens,
            long totalTokens,
            long calls
    ) { }

    public record UsageReport(
            String selectedMonth,
            String selectedProvider,
            String selectedModel,
            String currentMonth,
            long monthlyBudget,
            long selectedMonthTokens,
            long selectedMonthCalls,
            long currentMonthTokens,
            long currentMonthCalls,
            long totalTokens,
            long totalCalls,
            List<String> availableProviders,
            List<String> availableModels,
            List<MonthlyPoint> monthlyHistory,
            List<BucketStat> byProvider,
            List<BucketStat> byModel,
            List<BucketStat> byOperation,
            List<OperationModelStat> bestModelByOperation,
            List<BucketStat> bySchema,
            List<RecentEntry> recent
    ) { }

    @GetMapping
    public UsageReport report(
            @RequestParam(required = false) String month,
            @RequestParam(required = false) String provider,
            @RequestParam(required = false) String model) {
        User me = currentUser.currentUserOrNull();
        if (me == null) throw ApiException.unauthorized("Vui lòng đăng nhập lại");

        LocalDate current = quotaService.currentMonth();
        LocalDate filterMonth = parseMonth(month, current);
        String selectedLabel = filterMonth == null ? "ALL" : YearMonth.from(filterMonth).toString();
        String providerFilter = cleanFilter(provider);
        String modelFilter = cleanFilter(model);

        // Strictly private per reviewer account (each reviewer uses their own BYOK key)
        List<SystemAiUsageAudit> scopedAll = systemAudits.findByUserIdOrderByRecordedAtDesc(me.getId());

        long totalTokens = scopedAll.stream().mapToLong(SystemAiUsageAudit::getTokens).sum();
        long totalCalls = scopedAll.size();

        Map<LocalDate, long[]> monthAcc = new LinkedHashMap<>();
        long currentMonthTokens = 0;
        long currentMonthCalls = 0;

        for (SystemAiUsageAudit row : scopedAll) {
            LocalDate ym = row.getUsageMonth();
            if (ym != null) {
                long[] mp = monthAcc.computeIfAbsent(ym, ignored -> new long[2]);
                mp[0] += row.getTokens();
                mp[1] += 1;
                if (ym.equals(current)) {
                    currentMonthTokens += row.getTokens();
                    currentMonthCalls += 1;
                }
            }
        }

        List<MonthlyPoint> history = monthAcc.entrySet().stream()
                .sorted(Map.Entry.<LocalDate, long[]>comparingByKey().reversed())
                .limit(12)
                .map(e -> new MonthlyPoint(YearMonth.from(e.getKey()).toString(), e.getValue()[0], e.getValue()[1]))
                .toList();

        List<SystemAiUsageAudit> periodRows = filterMonth == null
                ? scopedAll
                : scopedAll.stream().filter(r -> filterMonth.equals(r.getUsageMonth())).toList();

        TreeSet<String> availableProviders = new TreeSet<>();
        for (SystemAiUsageAudit row : periodRows) {
            availableProviders.add(providerOf(row));
        }

        List<SystemAiUsageAudit> providerScoped = periodRows.stream()
                .filter(row -> providerFilter == null || providerFilter.equalsIgnoreCase(providerOf(row)))
                .toList();

        TreeSet<String> availableModels = new TreeSet<>();
        for (SystemAiUsageAudit row : providerScoped) {
            String m = safe(row.getModelName());
            if (!m.isEmpty()) availableModels.add(m);
        }

        List<SystemAiUsageAudit> filtered = providerScoped.stream()
                .filter(row -> modelFilter == null || safe(row.getModelName()).equalsIgnoreCase(modelFilter))
                .toList();

        long selectedTokens = filtered.stream().mapToLong(SystemAiUsageAudit::getTokens).sum();
        long selectedCalls = filtered.size();
        TopicVersions topics = new TopicVersions(schemaVersions.findSummaries());

        Map<String, long[]> providerAcc = new LinkedHashMap<>();
        Map<String, long[]> modelAcc = new LinkedHashMap<>();
        Map<String, long[]> opAcc = new LinkedHashMap<>();
        Map<String, long[]> schemaAcc = new LinkedHashMap<>();
        Map<String, Map<String, long[]>> opModelAcc = new LinkedHashMap<>();

        for (SystemAiUsageAudit row : filtered) {
            accumulate(providerAcc, providerOf(row), row.getTokens());
            String rawModel = safe(row.getModelName());
            String mName = rawModel.isEmpty() ? "(không rõ model)" : rawModel;
            accumulate(modelAcc, mName, row.getTokens());
            String op = safe(row.getOperation());
            accumulate(opAcc, op, row.getTokens());
            accumulate(schemaAcc, safe(row.getSchemaId()), row.getTokens());
            if (!op.isEmpty() && !rawModel.isEmpty()) {
                Map<String, long[]> byM = opModelAcc.computeIfAbsent(op, ignored -> new LinkedHashMap<>());
                accumulate(byM, rawModel, row.getTokens());
            }
        }

        List<BucketStat> byProvider = toBuckets(providerAcc, k -> k);
        List<BucketStat> byModel = toBuckets(modelAcc, k -> k);
        List<BucketStat> byOperation = toBuckets(opAcc, k -> k);
        List<OperationModelStat> bestModelByOperation = opModelAcc.entrySet().stream()
                .map(entry -> entry.getValue().entrySet().stream()
                        .map(meEntry -> {
                            long tok = meEntry.getValue()[0];
                            long calls = meEntry.getValue()[1];
                            long avg = calls > 0 ? Math.round((double) tok / calls) : tok;
                            return new OperationModelStat(entry.getKey(), meEntry.getKey(), avg, tok, calls);
                        })
                        .min(Comparator.comparingLong(OperationModelStat::avgTokens))
                        .orElse(null))
                .filter(java.util.Objects::nonNull)
                .sorted(Comparator.comparingLong(OperationModelStat::avgTokens))
                .toList();
        List<BucketStat> bySchema = toBuckets(schemaAcc, topics::nameOf)
                .stream().limit(20).toList();

        List<RecentEntry> recent = filtered.stream()
                .limit(100)
                .map(a -> new RecentEntry(
                        a.getId().toString(),
                        displayName(me),
                        a.getOperation(),
                        a.getSchemaId(),
                        topics.nameOf(a.getSchemaId()),
                        a.getSchemaVersion(),
                        topics.statusOf(a.getSchemaId(), a.getSchemaVersion()),
                        a.getProvider(),
                        a.getModelName(),
                        a.getTokens(),
                        YearMonth.from(a.getUsageMonth()).toString(),
                        a.getRecordedAt()))
                .toList();

        return new UsageReport(
                selectedLabel,
                providerFilter == null ? "ALL" : providerFilter,
                modelFilter == null ? "ALL" : modelFilter,
                YearMonth.from(current).toString(),
                quotaService.internalMonthlyTokenBudget(),
                selectedTokens,
                selectedCalls,
                currentMonthTokens,
                currentMonthCalls,
                totalTokens,
                totalCalls,
                List.copyOf(availableProviders),
                List.copyOf(availableModels),
                history,
                byProvider,
                byModel,
                byOperation,
                bestModelByOperation,
                bySchema,
                recent
        );
    }

    private static void accumulate(Map<String, long[]> map, String key, long tokens) {
        long[] pair = map.computeIfAbsent(key, ignored -> new long[2]);
        pair[0] += tokens;
        pair[1] += 1;
    }

    private static List<BucketStat> toBuckets(Map<String, long[]> map, java.util.function.Function<String, String> labelFn) {
        return map.entrySet().stream()
                .map(e -> new BucketStat(e.getKey(), labelFn.apply(e.getKey()), e.getValue()[0], e.getValue()[1]))
                .sorted(Comparator.comparingLong(BucketStat::tokens).reversed())
                .toList();
    }

    private static String displayName(User user) {
        return safe(user.getFullName()).isEmpty() ? user.getEmail() : user.getFullName();
    }

    /** Use counted without a provider was served by the system's own. */
    private static String providerOf(SystemAiUsageAudit row) {
        return safe(row.getProvider()).isEmpty() ? "system" : safe(row.getProvider());
    }

    private static String safe(String s) {
        return s == null ? "" : s.trim();
    }

    private static String cleanFilter(String raw) {
        if (raw == null || raw.isBlank() || "ALL".equalsIgnoreCase(raw.trim())) return null;
        return raw.trim();
    }

    private static LocalDate parseMonth(String raw, LocalDate fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        if ("ALL".equalsIgnoreCase(raw.trim())) return null;
        try {
            return YearMonth.parse(raw.trim()).atDay(1);
        } catch (DateTimeParseException ex) {
            throw ApiException.badRequest("Định dạng tháng không hợp lệ (cần YYYY-MM hoặc ALL)");
        }
    }
}

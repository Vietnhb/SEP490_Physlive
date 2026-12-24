package com.example.backend.system.reviewer.controller;

import com.example.backend.base.crud.model.enums.LifecycleStatus;
import com.example.backend.exception.ApiException;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.example.backend.system.physics.repository.SchemaVersionRepository;
import com.example.backend.system.reviewer.model.entity.SystemAiUsageAudit;
import com.example.backend.system.reviewer.repository.SystemAiUsageAuditRepository;
import com.example.backend.system.school.service.AiQuotaService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeSet;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Internal platform AI token reporting for reviewers (separate from school quotas), filterable by month, provider, and model. */
@RestController
@RequestMapping("/api/reviewer/ai-usage")
@RequiredArgsConstructor
public class ReviewerAiUsageController {
    private final SystemAiUsageAuditRepository systemAudits;
    private final SchemaVersionRepository schemaVersions;
    private final AiQuotaService quotaService;

    public record MonthlyPoint(String month, long tokens, long calls) { }

    public record BucketStat(String key, String label, long tokens, long calls) { }

    public record UserStat(Integer userId, String userName, long tokens, long calls) { }

    public record RecentEntry(
            String id,
            String userName,
            String operation,
            String schemaId,
            String topicName,
            String schemaVersion,
            String provider,
            String modelName,
            long tokens,
            String usageMonth,
            Instant recordedAt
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
            List<BucketStat> byOperation,
            List<BucketStat> bySchema,
            List<UserStat> byUser,
            List<RecentEntry> recent
    ) { }

    @GetMapping
    public UsageReport report(
            @RequestParam(required = false) String month,
            @RequestParam(required = false) String provider,
            @RequestParam(required = false) String model) {
        LocalDate current = quotaService.currentMonth();
        LocalDate filterMonth = parseMonth(month, current);
        String selectedLabel = filterMonth == null ? "ALL" : YearMonth.from(filterMonth).toString();
        String providerFilter = cleanFilter(provider);
        String modelFilter = cleanFilter(model);

        long totalTokens = systemAudits.sumAllTokens();
        long totalCalls = systemAudits.countAllCalls();
        long currentMonthTokens = systemAudits.sumTokensByMonth(current);
        long currentMonthCalls = systemAudits.countCallsByMonth(current);

        List<MonthlyPoint> history = systemAudits.aggregateByMonth(PageRequest.of(0, 12)).stream()
                .map(row -> new MonthlyPoint(
                        YearMonth.from((LocalDate) row[0]).toString(),
                        ((Number) row[1]).longValue(),
                        ((Number) row[2]).longValue()))
                .toList();

        List<SystemAiUsageAudit> periodRows = filterMonth == null
                ? systemAudits.findAllWithUser()
                : systemAudits.findAllWithUserByMonth(filterMonth);

        TreeSet<String> availableProviders = new TreeSet<>();
        for (SystemAiUsageAudit row : periodRows) {
            String prov = safe(row.getProvider()).isEmpty() ? "system" : safe(row.getProvider());
            availableProviders.add(prov);
        }

        List<SystemAiUsageAudit> providerScoped = periodRows.stream()
                .filter(row -> {
                    if (providerFilter == null) return true;
                    String prov = safe(row.getProvider()).isEmpty() ? "system" : safe(row.getProvider());
                    return providerFilter.equalsIgnoreCase(prov);
                })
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
        Map<String, String> nameBySchemaId = resolveSchemaNames();

        Map<String, long[]> providerAcc = new LinkedHashMap<>();
        Map<String, long[]> opAcc = new LinkedHashMap<>();
        Map<String, long[]> schemaAcc = new LinkedHashMap<>();
        Map<Integer, String> userNames = new HashMap<>();
        Map<Integer, long[]> userAcc = new LinkedHashMap<>();

        for (SystemAiUsageAudit row : filtered) {
            String prov = safe(row.getProvider()).isEmpty() ? "system" : row.getProvider();
            accumulate(providerAcc, prov, row.getTokens());
            accumulate(opAcc, safe(row.getOperation()), row.getTokens());
            accumulate(schemaAcc, safe(row.getSchemaId()), row.getTokens());
            Integer uid = row.getUser().getId();
            userNames.putIfAbsent(uid, displayName(row));
            long[] ua = userAcc.computeIfAbsent(uid, ignored -> new long[2]);
            ua[0] += row.getTokens();
            ua[1] += 1;
        }

        List<BucketStat> byProvider = toBuckets(providerAcc, k -> k);
        List<BucketStat> byOperation = toBuckets(opAcc, k -> k);
        List<BucketStat> bySchema = toBuckets(schemaAcc, k -> k.isBlank() ? "" : nameBySchemaId.getOrDefault(k.toLowerCase(Locale.ROOT), k))
                .stream().limit(20).toList();
        List<UserStat> byUser = userAcc.entrySet().stream()
                .map(e -> new UserStat(e.getKey(), userNames.get(e.getKey()), e.getValue()[0], e.getValue()[1]))
                .sorted(Comparator.comparingLong(UserStat::tokens).reversed())
                .toList();

        List<RecentEntry> recent = filtered.stream()
                .limit(50)
                .map(a -> new RecentEntry(
                        a.getId().toString(),
                        displayName(a),
                        a.getOperation(),
                        a.getSchemaId(),
                        a.getSchemaId() == null ? null : nameBySchemaId.getOrDefault(a.getSchemaId().toLowerCase(Locale.ROOT), a.getSchemaId()),
                        a.getSchemaVersion(),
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
                byOperation,
                bySchema,
                byUser,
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

    private static String displayName(SystemAiUsageAudit a) {
        return a.getUser().getFullName() != null && !a.getUser().getFullName().isBlank()
                ? a.getUser().getFullName()
                : a.getUser().getEmail();
    }

    private static String safe(String s) {
        return s == null ? "" : s.trim();
    }

    private static String cleanFilter(String raw) {
        if (raw == null || raw.isBlank() || "ALL".equalsIgnoreCase(raw.trim())) return null;
        return raw.trim();
    }

    private Map<String, String> resolveSchemaNames() {
        Map<String, String> names = new HashMap<>();
        List<SchemaVersion> all = schemaVersions.findAll();
        for (SchemaVersion sv : all) {
            if (sv.getSchemaId() == null || sv.getName() == null || sv.getName().isBlank()) continue;
            String key = sv.getSchemaId().toLowerCase(Locale.ROOT);
            if (sv.getLifecycleStatus() == LifecycleStatus.APPROVED || !names.containsKey(key)) {
                names.put(key, sv.getName());
            }
        }
        return names;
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

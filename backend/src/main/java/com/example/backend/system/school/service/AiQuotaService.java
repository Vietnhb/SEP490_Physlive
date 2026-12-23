package com.example.backend.system.school.service;

import com.example.backend.config.VnpayProperties;
import com.example.backend.exception.ApiException;
import com.example.backend.integration.ai.AiUsageMeter;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.reviewer.model.entity.SystemAiUsageAudit;
import com.example.backend.system.reviewer.repository.SystemAiUsageAuditRepository;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.model.entity.TokenUsageAudit;
import com.example.backend.system.school.repository.SchoolRepository;
import com.example.backend.system.school.repository.TokenUsageAuditRepository;
import java.time.LocalDate;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Meters AI token usage along two separate cost centers:
 * - School accounts: enforced against the school's monthly licence quota and written to {@code token_usage_audits}.
 * - Internal platform accounts (reviewers, managers without a school): recorded in {@code system_ai_usage_audits}
 *   so internal R&D / sandbox testing never mixes with school billing quotas.
 */
@Service
@RequiredArgsConstructor
public class AiQuotaService implements AiUsageMeter {
    private final CurrentUserService currentUser;
    private final SchoolRepository schools;
    private final TokenUsageAuditRepository audits;
    private final SystemAiUsageAuditRepository systemAudits;
    private final VnpayProperties vnpay;

    /** Optional monthly token cap for internal platform calls (0 = unlimited). */
    @Value("${physlive.ai.internal.monthly-token-budget:0}")
    private long internalMonthlyTokenBudget;

    public record UsageSummary(long tokens, int calls) { }

    private static final class InternalScope {
        final String schemaId;
        final String schemaVersion;
        final String operationPrefix;
        final String provider;
        final String modelName;
        long tokens;
        int calls;

        InternalScope(String schemaId, String schemaVersion, String operationPrefix, String provider, String modelName) {
            this.schemaId = schemaId;
            this.schemaVersion = schemaVersion;
            this.operationPrefix = operationPrefix == null ? "" : operationPrefix;
            this.provider = provider;
            this.modelName = modelName;
        }
    }

    private final ThreadLocal<InternalScope> internalScope = new ThreadLocal<>();

    public void beginInternalScope(String schemaId, String schemaVersion, String operationPrefix) {
        beginInternalScope(schemaId, schemaVersion, operationPrefix, null, null);
    }

    public void beginInternalScope(String schemaId, String schemaVersion, String operationPrefix, String provider, String modelName) {
        internalScope.set(new InternalScope(schemaId, schemaVersion, operationPrefix, provider, modelName));
    }

    public UsageSummary endInternalScope() {
        InternalScope scope = internalScope.get();
        internalScope.remove();
        return scope == null ? new UsageSummary(0, 0) : new UsageSummary(scope.tokens, scope.calls);
    }

    public long internalMonthlyTokenBudget() {
        return internalMonthlyTokenBudget;
    }

    public LocalDate currentMonth() {
        return LocalDate.now(vnpay.zoneId()).withDayOfMonth(1);
    }

    /** What the school has used this month; a count kept for an earlier month is spent and starts again from zero. */
    public long usedThisMonth(School school) {
        return currentMonth().equals(school.getTokenUsageMonth()) && school.getUsedTokens() != null ? school.getUsedTokens() : 0;
    }

    @Override
    @Transactional(readOnly = true)
    public void requireAllowance() {
        User user = currentUser.currentUserOrNull();
        if (user == null) return;
        UUID schoolId = user.getSchool() == null ? null : user.getSchool().getId();
        if (schoolId == null) {
            if (internalMonthlyTokenBudget > 0 && systemAudits.sumTokensByMonth(currentMonth()) >= internalMonthlyTokenBudget) {
                throw ApiException.forbidden("Đã đạt ngân sách token AI nội bộ của tháng này. Vui lòng liên hệ quản trị viên để điều chỉnh hạn mức.");
            }
            return;
        }
        School school = schools.findById(schoolId).orElse(null);
        if (school == null || school.getMonthlyTokenQuota() == null) return;
        if (usedThisMonth(school) >= school.getMonthlyTokenQuota())
            throw ApiException.forbidden("Trường đã dùng hết hạn mức AI của tháng này. Hạn mức sẽ được làm mới vào đầu tháng sau, hoặc trường có thể nâng gói bản quyền.");
    }

    /** Kept in a transaction of its own: the provider has spent the tokens even if the caller's work fails afterwards. */
    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordUsage(String operation, long tokens) {
        User user = currentUser.currentUserOrNull();
        if (user == null || tokens <= 0) return;
        UUID schoolId = user.getSchool() == null ? null : user.getSchool().getId();
        LocalDate month = currentMonth();
        if (schoolId == null) {
            InternalScope scope = internalScope.get();
            String op = scope != null && !scope.operationPrefix.isEmpty()
                    ? scope.operationPrefix + operation
                    : operation;
            SystemAiUsageAudit audit = new SystemAiUsageAudit();
            audit.setUser(user);
            audit.setTokens(tokens);
            audit.setOperation(op.length() > 64 ? op.substring(0, 64) : op);
            if (scope != null) {
                audit.setSchemaId(scope.schemaId);
                audit.setSchemaVersion(scope.schemaVersion);
                audit.setProvider(scope.provider);
                audit.setModelName(scope.modelName);
                scope.tokens += tokens;
                scope.calls += 1;
            }
            audit.setUsageMonth(month);
            systemAudits.save(audit);
            return;
        }
        School school = schools.findByIdForUpdate(schoolId).orElse(null);
        if (school == null) return;
        school.setUsedTokens(usedThisMonth(school) + tokens);
        school.setTokenUsageMonth(month);
        schools.save(school);
        TokenUsageAudit audit = new TokenUsageAudit();
        audit.setSchool(school);
        audit.setUser(user);
        audit.setTokens(tokens);
        audit.setOperation(operation);
        audit.setUsageMonth(month);
        audits.save(audit);
    }
}

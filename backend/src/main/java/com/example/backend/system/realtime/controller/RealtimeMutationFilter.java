package com.example.backend.system.realtime.controller;

import com.example.backend.system.realtime.dto.RealtimeViewer;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Optional;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@RequiredArgsConstructor
public class RealtimeMutationFilter extends OncePerRequestFilter {
    public static final String CLIENT_ID_HEADER = "X-PhysLive-Client";
    private static final Set<String> MUTATION_METHODS = Set.of("POST", "PUT", "PATCH", "DELETE");
    /**
     * Sent as POST, but they only solve, check or sign in: nothing another screen shows has changed. A student moving a
     * slider would otherwise make every open page in the system read its data again.
     */
    private static final java.util.regex.Pattern CHANGES_NOTHING = java.util.regex.Pattern.compile("/api/(?:"
            + "assignments/(?:personal-preview|[^/]+/simulation/(?:compute|adjust))"
            + "|simulation/(?:compute|render-diagnostics)"
            + "|auth/(?:login|google|logout|school-checkout/check|payments/[^/]+/confirm)"
            + "|jobs/.*"
            + "|school/billing/quote"
            + "|schools/[^/]+/imports/preview"
            + "|reviewer/schema-versions/dry-run"
            + "|reviewer/schema-versions/ai-extract"
            + "|reviewer/schema-versions/sandbox/.*"
            + "|reviewer/sandbox-simulations/[^/]+/compute"
            + "|(?:reviewer|schools/[^/]+)/library/simulations/[^/]+/compute)");
    private final Optional<RealtimeEvents> realtime;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        chain.doFilter(request, response);
        if (response.getStatus() >= 400 || !changesData(request)
                || Boolean.TRUE.equals(request.getAttribute(RealtimeChangePublisher.PUBLISHED_ATTRIBUTE))) return;
        RealtimeViewer by = RealtimeViewer.of(request.getAttribute(RealtimeViewer.USER_ATTRIBUTE));
        String client = request.getHeader(CLIENT_ID_HEADER);
        realtime.ifPresent(events -> {
            if (by.id() == null) events.publish(request.getRequestURI(), client);
            else events.publish(request.getRequestURI(), client, by);
        });
    }

    private boolean changesData(HttpServletRequest request) {
        String path = request.getRequestURI();
        if (!path.startsWith("/api/") || path.startsWith("/api/realtime/")) return false;
        if (CHANGES_NOTHING.matcher(path).matches()) return false;
        return MUTATION_METHODS.contains(request.getMethod())
            || path.equals("/api/auth/payments/vnpay/ipn");
    }
}

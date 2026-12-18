package com.example.backend.system.simulation.service;

import com.example.backend.system.notification.service.NotificationService;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.example.backend.system.physics.service.FreeModel;
import com.example.backend.system.physics.service.LawChecks;
import com.example.backend.system.physics.service.SchemaDefinitionService;
import com.example.backend.system.physics.service.SchemaEquationRuntime;
import com.example.backend.system.realtime.controller.RealtimeChangePublisher;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import static com.example.backend.system.physics.model.SpecKeys.LAW_CATALOGUE;

/**
 * Checks every saved simulation again against today's approved law catalogues and the reviewers' "no law needed"
 * decisions, after a reviewer approves a topic or decides a law gap. Only the verdict changes (status, law checks,
 * flags); the model, its numbers and its timeline stay as the teacher saved them. When a run's label changes, either
 * way, its owner is told through the bell. Calls no AI: the saved model is solved and checked again locally.
 */
@Service
public class SimulationRecheckService {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(SimulationRecheckService.class);
    private static final String STATUS = "status";
    private static final String FLAGGED = FreeModel.FLAGGED;
    private static final long SETTLE_MILLIS = 10_000;

    /** How one pass went: runs looked at, runs whose verdict was rewritten, runs whose label changed, runs that failed to solve. */
    public record Summary(int checked, int updated, int relabelled, int failed) { }

    private final NamedParameterJdbcTemplate jdbc;
    private final SchemaDefinitionService schemas;
    private final ObjectMapper json;
    private final FreeModel models;
    private final LawGapSink gaps;
    private final RealtimeChangePublisher changes;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "simulation-recheck");
        thread.setDaemon(true);
        return thread;
    });
    /** A pass is waiting to start; decisions made meanwhile are covered by it. */
    private final AtomicBoolean queued = new AtomicBoolean();
    private final AtomicReference<String> reason = new AtomicReference<>();

    public SimulationRecheckService(NamedParameterJdbcTemplate jdbc, SchemaDefinitionService schemas, SchemaEquationRuntime equations,
            ObjectMapper json, ObjectProvider<LawGapSink> gaps, RealtimeChangePublisher changes) {
        this.jdbc = jdbc;
        this.schemas = schemas;
        this.json = json;
        this.models = new FreeModel(json, equations);
        this.gaps = gaps.getIfAvailable();
        this.changes = changes;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onDecision(CatalogueDecision decision) {
        request(decision.reason());
    }

    /** Starts a pass in the background, or joins the one already waiting; the reviewer never waits for it. */
    public void request(String why) {
        reason.set(why);
        if (!queued.compareAndSet(false, true)) return;
        worker.submit(() -> {
            // decisions made one after another (a reviewer approving several topics) share one pass
            try {
                Thread.sleep(SETTLE_MILLIS);
            } catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
                return;
            }
            queued.set(false);
            try {
                Summary summary = recheckAll(reason.get());
                log.info("SIMULATION_RECHECK checked={} updated={} relabelled={} failed={}",
                        summary.checked(), summary.updated(), summary.relabelled(), summary.failed());
            } catch (RuntimeException failure) {
                log.warn("SIMULATION_RECHECK_FAILED {}", failure.toString());
            }
        });
    }

    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }

    private record Saved(UUID run, UUID simulation, int owner, String schemaId, ObjectNode spec, JsonNode parameters,
                         ObjectNode validation, UUID item, String title) { }

    /** One pass over every saved run with a written model; returns what it did. */
    public Summary recheckAll(String why) {
        JsonNode catalogue = catalogue();
        Set<String> dismissed = gaps == null ? Set.of() : gaps.dismissedKeys();
        String because = why == null || why.isBlank() ? "Danh mục định luật được cập nhật" : why;
        if (because.length() > 200) because = because.substring(0, 197) + "...";
        int checked = 0;
        int updated = 0;
        int relabelled = 0;
        int failed = 0;
        for (Saved saved : savedRuns()) {
            checked++;
            ObjectNode fresh;
            try {
                fresh = verdict(saved, catalogue, dismissed);
            } catch (RuntimeException failure) {
                failed++;
                log.debug("SIMULATION_RECHECK_SKIPPED run={} {}", saved.run(), failure.getMessage());
                continue;
            }
            if (sameVerdict(saved.validation(), fresh)) continue;
            String before = saved.validation().path(STATUS).asText();
            String after = fresh.path(STATUS).asText();
            store(saved, fresh);
            updated++;
            if (!before.equals(after)) {
                relabelled++;
                record(saved, before, after, because);
            }
        }
        if (relabelled > 0) changes.changed(NotificationService.TOPIC);
        return new Summary(checked, updated, relabelled, failed);
    }

    private JsonNode catalogue() {
        List<JsonNode> all = new ArrayList<>();
        for (SchemaVersion schema : schemas.approvedSchemas())
            if (schema.getDefinition().path(LAW_CATALOGUE).isObject()) all.add(schema.getDefinition().path(LAW_CATALOGUE));
        return LawChecks.merge(json, all);
    }

    /** The latest run of every simulation built from a written model, without its (large) timeline and drawing. */
    private List<Saved> savedRuns() {
        return jdbc.query("""
                SELECT r.id AS run_id, s.id AS simulation_id, s.owner_id, s.schema_id,
                  ((r.result->'simulationSpec') - 'solverTimeline' - 'visualProgram' - 'presentation')::text AS spec,
                  coalesce(r.result->'savedParameters','{}'::jsonb)::text AS parameters,
                  (r.result->'validation')::text AS validation,
                  item.id AS item_id, item.title
                FROM simulations s JOIN simulation_runs r ON r.id=s.latest_run_id
                LEFT JOIN LATERAL (SELECT li.id,li.title FROM library_items li WHERE li.simulation_id=s.id
                  ORDER BY (li.owner_id=s.owner_id) DESC,li.created_at LIMIT 1) item ON true
                WHERE r.result->'simulationSpec'->'model' IS NOT NULL AND r.result->'validation' IS NOT NULL
                """, Map.of(), (row, i) -> new Saved(row.getObject("run_id", UUID.class), row.getObject("simulation_id", UUID.class),
                row.getInt("owner_id"), row.getString("schema_id"), (ObjectNode) read(row.getString("spec")),
                read(row.getString("parameters")), (ObjectNode) read(row.getString("validation")),
                row.getObject("item_id", UUID.class), row.getString("title")));
    }

    /** The saved model solved and checked again, with the reviewers' decisions applied and the saved run's own notes kept. */
    private ObjectNode verdict(Saved saved, JsonNode catalogue, Set<String> dismissed) {
        ObjectNode computed = models.compute(catalogue, saved.spec(), saved.parameters());
        ObjectNode fresh = (ObjectNode) computed.path("validation");
        ReviewerWaivers.apply(fresh, saved.spec(), saved.schemaId(), dismissed);
        for (String kept : List.of("topicVersion", "reviewNotice"))
            if (saved.validation().has(kept)) fresh.set(kept, saved.validation().get(kept));
        return fresh;
    }

    /** Same label, same laws met or broken, same quantities left unchecked: nothing worth rewriting. */
    static boolean sameVerdict(JsonNode before, JsonNode after) {
        if (!before.path(STATUS).asText().equals(after.path(STATUS).asText())) return false;
        if (!before.path("uncheckedQuantities").equals(after.path("uncheckedQuantities"))) return false;
        return outcomes(before).equals(outcomes(after));
    }

    private static Map<String, String> outcomes(JsonNode validation) {
        Map<String, String> all = new HashMap<>();
        for (JsonNode check : validation.path("lawChecks"))
            all.put(check.path("law").asText() + check.path("scope"), check.path(STATUS).asText());
        return all;
    }

    private void store(Saved saved, ObjectNode fresh) {
        fresh.put("recheckedAt", Instant.now().toString());
        String text = fresh.toString();
        boolean flagged = FLAGGED.equals(fresh.path(STATUS).asText());
        Map<String, Object> p = new HashMap<>();
        p.put("run", saved.run());
        p.put("simulation", saved.simulation());
        p.put("validation", text);
        p.put("passed", !flagged);
        p.put("spec", flagged ? FLAGGED : "PASSED");
        jdbc.update("""
                UPDATE simulation_runs SET result=jsonb_set(result,'{validation}',CAST(:validation AS jsonb)),
                  validation_checkpoints=CAST(:validation AS jsonb), validation_passed=:passed, updated_at=now() WHERE id=:run
                """, p);
        jdbc.update("""
                UPDATE specifications SET validation_status=:spec, validation_result=CAST(:validation AS jsonb)
                WHERE id=(SELECT specification_id FROM simulations WHERE id=:simulation)
                """, p);
    }

    private void record(Saved saved, String before, String after, String because) {
        Map<String, Object> p = new HashMap<>();
        p.put("id", UUID.randomUUID());
        p.put("simulation", saved.simulation());
        p.put("owner", saved.owner());
        p.put("item", saved.item());
        p.put("title", saved.title());
        p.put("before", before);
        p.put("after", after);
        p.put("reason", because);
        jdbc.update("""
                INSERT INTO simulation_label_changes(id,simulation_id,owner_id,library_item_id,title,from_status,to_status,reason)
                VALUES(:id,:simulation,:owner,:item,:title,:before,:after,:reason)
                """, p);
    }

    private JsonNode read(String text) {
        try {
            return text == null ? json.createObjectNode() : json.readTree(text);
        } catch (JsonProcessingException invalid) {
            throw new IllegalStateException("Saved run is not valid JSON", invalid);
        }
    }
}

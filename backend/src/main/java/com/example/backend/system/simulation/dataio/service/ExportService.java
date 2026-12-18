package com.example.backend.system.simulation.dataio.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.example.backend.system.physics.service.SchemaService;
import com.example.backend.system.problem.mapper.ProblemResponseMapper;
import com.example.backend.system.problem.model.entity.Specification;
import com.example.backend.system.problem.repository.SpecificationRepository;
import com.example.backend.system.simulation.dto.SimulationResponse;
import com.example.backend.system.simulation.model.entity.Simulation;
import com.example.backend.system.simulation.repository.SimulationRepository;
import com.example.backend.system.simulation.repository.SimulationRunRepository;
import com.example.backend.system.simulation.service.SimulationService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class ExportService {
    private static final String SPECIFICATION_NOT_FOUND = "Không tìm thấy đặc tả mô phỏng";
    private static final String SPECIFICATION = "specification";
    private static final String SIMULATION = "simulation";
    private final SpecificationRepository specificationRepository;
    private final SimulationRepository simulationRepository;
    private final SimulationRunRepository simulationRunRepository;
    private final CurrentUserService currentUserService;
    private final SimulationService simulationService;
    private final SchemaService schemaService;
    private final ProblemResponseMapper problemMapper;
    private final ObjectMapper objectMapper;
    private final com.example.backend.system.curriculum.repository.TopicRepository topicRepository;

    @Transactional(readOnly = true)
    public byte[] specificationJson(java.util.UUID specificationId) {
        User user = currentUserService.requireCurrentUser();
        Specification specification = specificationRepository.findByIdAndSubmissionOwner(specificationId, user)
                .orElseThrow(() -> ApiException.notFound(SPECIFICATION_NOT_FOUND));
        Simulation simulation = findSimulation(specificationId, user);
        ObjectNode document = objectMapper.createObjectNode();
        document.set(SPECIFICATION, objectMapper.valueToTree(problemMapper.toSpecification(specification)));
        List<SchemaVersion> schemas = schemaService.list(false);
        schemas.stream().filter(schema -> schema.getSchemaId().equalsIgnoreCase(resolveSchema(specification))
                        && schema.getVersion().equals(specification.getSchemaVersion()))
                .findFirst().ifPresent(schema -> document.set("schema", objectMapper.valueToTree(schema)));
        ObjectNode solver = objectMapper.createObjectNode();
        if (simulation == null || simulation.getSolverVersion() == null) {
            solver.putNull("solverId");
            solver.putNull("version");
        } else {
            String[] binding = simulation.getSolverVersion().split(":", 2);
            solver.set("version", objectMapper.getNodeFactory().textNode(binding[0]));
            solver.set("solverId", objectMapper.getNodeFactory().textNode(
                    binding.length > 1 ? binding[1] : simulation.getSolverVersion()));
        }
        document.set("solverMetadata", solver);
        document.set(SIMULATION, simulation == null ? objectMapper.nullNode() : objectMapper.valueToTree(simulationService.get(simulation.getId())));
        document.set("validationResults", specification.getValidationResult());
        try {
            return objectMapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(document);
        } catch (Exception ex) {
            throw ApiException.internal("Không thể xuất đặc tả mô phỏng");
        }
    }

    @Transactional(readOnly = true)
    public byte[] simulationCsv(java.util.UUID specificationId) {
        User user = currentUserService.requireCurrentUser();
        Simulation simulation = findSimulation(specificationId, user);
        Series series = series(simulation, simulationService.get(simulation.getId()));
        StringBuilder csv = new StringBuilder("time");
        List<String> columns = new ArrayList<>(series.values().keySet());
        for (String column : columns)
            csv.append(',').append(column);
        csv.append('\n');
        for (int i = 0; i < series.time().size(); i++) {
            csv.append(series.time().get(i));
            for (String column : columns)
                csv.append(',').append(cell(series.values().get(column), i));
            csv.append('\n');
        }
        return csv.toString().getBytes(StandardCharsets.UTF_8);
    }

    @Transactional(readOnly = true)
    public byte[] simulationPdf(java.util.UUID specificationId) {
        User user = currentUserService.requireCurrentUser();
        Simulation simulation = findSimulation(specificationId, user);
        SimulationResponse response = simulationService.get(simulation.getId());
        Series series = series(simulation, response);
        var specification = simulation.getSpecification();
        var submission = specification.getSubmission();
        String problem = submission == null ? null
                : submission.getEditableText() != null && !submission.getEditableText().isBlank() ? submission.getEditableText() : submission.getOriginalText();
        JsonNode raw = response.rawResult() != null && !response.rawResult().isEmpty() ? response.rawResult()
                : simulationRunRepository.findFirstBySimulationIdOrderByCreatedAtDesc(simulation.getId()).map(run -> run.getResult()).orElse(null);
        JsonNode fieldMeta = raw == null ? null : raw.path("simulationSpec").path("solverFieldMeta");
        String topic = topicName(specification.getTopic());
        try {
            return SimulationPdfWriter.write(new SimulationPdfWriter.Report(problem, topic, response.validationPassed(), inputs(raw),
                    response.scalarOutputs() == null ? Map.of() : response.scalarOutputs(), series, fieldMeta));
        } catch (Exception ex) {
            throw ApiException.internal("Không thể xuất báo cáo PDF");
        }
    }

    @Transactional(readOnly = true)
    public byte[] offlineReplayHtml(java.util.UUID specificationId) {
        User user = currentUserService.requireCurrentUser();
        Specification specification = specificationRepository.findByIdAndSubmissionOwner(specificationId, user)
                .orElseThrow(() -> ApiException.notFound(SPECIFICATION_NOT_FOUND));
        Simulation simulation = simulationRepository.findByOwnerIdOrderByCreatedAtDesc(user.getId()).stream()
                .filter(item -> item.getSpecification().getId().equals(specificationId))
                .findFirst().orElseThrow(() -> ApiException.notFound("Không tìm thấy lượt chạy mô phỏng"));
        if (!java.util.Set.of("PASSED", "FLAGGED").contains(specification.getValidationStatus())) {
            throw ApiException.conflict("Chỉ có thể xuất bản phát lại ngoại tuyến cho mô phỏng đã kiểm định");
        }
        SimulationResponse response = simulationService.get(simulation.getId());
        ObjectNode bundle = objectMapper.createObjectNode();
        bundle.set(SPECIFICATION, objectMapper.valueToTree(problemMapper.toSpecification(specification)));
        bundle.set(SIMULATION, simulationNode(simulation, response));
        String payload;
        try {
            payload = objectMapper.writeValueAsString(bundle).replace("</", "<\\/");
        } catch (Exception exception) {
            throw ApiException.internal("Không thể tạo bản phát lại ngoại tuyến");
        }
        String html = """
                <!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
                <title>PhysLive Offline Replay</title><style>
                body{font-family:system-ui;margin:0;background:#f4f7fb;color:#10213d}main{max-width:980px;margin:auto;padding:24px}
                header{display:flex;justify-content:space-between;align-items:center}canvas{width:100%%;height:420px;background:white;border:1px solid #cbd7e8;border-radius:18px}
                input{width:100%%}.meta{display:flex;gap:16px;flex-wrap:wrap}.meta span{background:#e5f3ed;padding:8px 12px;border-radius:999px}
                </style></head><body><main><header><div><small>PHYSLIVE OFFLINE REPLAY</small><h1 id="title"></h1></div><strong id="time"></strong></header>
                <canvas id="scene" width="960" height="420"></canvas><input id="timeline" type="range" min="0" value="0" step="1"><p><button id="play">▶ Phát</button></p><div class="meta" id="meta"></div>
                </main><script id="bundle" type="application/json">%s</script><script>
                const b=JSON.parse(document.getElementById('bundle').textContent),s=b.simulation,v=s.visualization||{},times=s.time||[];
                title.textContent=b.specification.schemaId;timeline.max=Math.max(0,times.length-1);meta.innerHTML=`<span>Schema ${b.specification.schemaVersion}</span><span>Validation ${s.validationPassed?'PASSED':'FAILED'}</span><span>${times.length} mẫu</span>`;
                const ctx=scene.getContext('2d');let timer=null;const pick=src=>{const d=src.indexOf('.');return s[src.slice(0,d)]?.[src.slice(d+1)]||[]};function draw(){const i=+timeline.value;ctx.clearRect(0,0,960,420);ctx.strokeStyle='#b8c5d8';ctx.beginPath();ctx.moveTo(50,330);ctx.lineTo(910,330);ctx.stroke();time.textContent=`t = ${(times[i]??0).toFixed(2)} s`;const list=v.series?.length?v.series:Object.keys(s.values||{}).slice(0,5).map(k=>({source:'values.'+k,label:k,unit:''}));list.forEach((x,n)=>{const raw=pick(x.source),vals=raw.filter(Number.isFinite);if(!vals.length)return;const lo=Math.min(...vals),hi=Math.max(...vals),px=60+(((raw[i]??lo)-lo)/Math.max(hi-lo,1e-9))*840;ctx.fillStyle=x.color||'#2563eb';ctx.beginPath();ctx.arc(px,130+n*52,14,0,Math.PI*2);ctx.fill();ctx.fillText(`${x.label}: ${(raw[i]??0).toFixed(3)} ${x.unit}`,60,115+n*52)});}
                timeline.oninput=draw;play.onclick=()=>{if(timer){clearInterval(timer);timer=null;play.textContent='▶ Phát';return}play.textContent='⏸ Dừng';timer=setInterval(()=>{timeline.value=(+timeline.value+1)%%Math.max(1,times.length);draw()},50)};draw();
                </script></body></html>
                """
                .formatted(payload);
        return html.getBytes(StandardCharsets.UTF_8);
    }

    @Transactional(readOnly = true)
    public byte[] slidesHtml(java.util.UUID specificationId) {
        User user = currentUserService.requireCurrentUser();
        Specification specification = specificationRepository.findByIdAndSubmissionOwner(specificationId, user)
                .orElseThrow(() -> ApiException.notFound(SPECIFICATION_NOT_FOUND));
        if (!java.util.Set.of("PASSED", "FLAGGED").contains(specification.getValidationStatus())) {
            throw ApiException.conflict("Chỉ có thể xuất bản trình chiếu cho mô phỏng đã kiểm định");
        }
        Simulation simulation = findSimulation(specificationId, user);
        SimulationResponse response = simulationService.get(simulation.getId());
        ObjectNode bundle = objectMapper.createObjectNode();
        bundle.set(SPECIFICATION, objectMapper.valueToTree(problemMapper.toSpecification(specification)));
        bundle.set(SIMULATION, simulationNode(simulation, response));
        try {
            String payload = objectMapper.writeValueAsString(bundle).replace("</", "<\\/");
            String html = """
                    <!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
                    <title>PhysLive - Slides</title><style>
                    *{box-sizing:border-box}body{margin:0;background:#eef4fb;color:#15233b;font-family:Inter,system-ui,sans-serif}.deck{width:min(1100px,100%%);margin:auto;padding:28px}.slide{min-height:620px;margin:0 0 22px;padding:54px;border:1px solid #d8e2ef;border-radius:24px;background:#fff;box-shadow:0 8px 28px #233d5c14;page-break-after:always}.kicker{color:#3569b8;font-size:12px;font-weight:800;letter-spacing:.12em}.title{font-size:46px;line-height:1.08;margin:18px 0 14px}.muted{color:#667892;line-height:1.7}.metric-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:36px}.metric{padding:20px;border-radius:16px;background:#f1f6fd}.metric strong{display:block;margin-top:8px;font-size:28px;color:#2563eb}.table{width:100%%;border-collapse:collapse;margin-top:26px}.table th,.table td{text-align:left;padding:13px 10px;border-bottom:1px solid #e1e8f0}.table th{color:#5c7190;font-size:12px}.result{padding:18px;border-radius:16px;background:#f5f8fc;margin-top:14px}.controls{display:flex;gap:10px;flex-wrap:wrap}.controls span{padding:8px 12px;border-radius:999px;background:#e8f1fd;color:#244e88}@media print{body{background:#fff}.deck{padding:0}.slide{border:0;box-shadow:none;margin:0;border-radius:0}}
                    </style></head><body><main class="deck" id="deck"></main><script id="bundle" type="application/json">%s</script><script>
                    const b=JSON.parse(document.getElementById('bundle').textContent),s=b.simulation,q=b.specification,deck=document.getElementById('deck');const params=Object.entries(s.parameters||{}).map(([k,v])=>`<span>${k}: ${v}</span>`).join('');const quantities=(q.quantities||[]).map(x=>`<tr><td>${x.name}</td><td>${x.normalizedValue}</td><td>${x.normalizedUnit}</td></tr>`).join('');const values=Object.entries(s.values||{}).map(([k,v])=>`<div class="result"><strong>${k}</strong><br>Điểm đầu: ${v[0]??'—'} · Điểm cuối: ${v[v.length-1]??'—'} · ${v.length} mẫu</div>`).join('');deck.innerHTML=`<section class="slide"><span class="kicker">PHYSLIVE / SIMULATION SLIDES</span><h1 class="title">${q.schemaId||'Mô phỏng vật lý'}</h1><p class="muted">Bộ slide được tạo từ specification đã kiểm chứng độc lập.</p><div class="metric-grid"><div class="metric">Validation<strong>${s.validationPassed?'PASS':'FAIL'}</strong></div><div class="metric">Schema<strong>${q.schemaVersion||'—'}</strong></div><div class="metric">Samples<strong>${(s.time||[]).length}</strong></div></div></section><section class="slide"><span class="kicker">01 / INPUT</span><h2>Các đại lượng đầu vào</h2><table class="table"><thead><tr><th>Tên</th><th>Giá trị chuẩn hóa</th><th>Đơn vị</th></tr></thead><tbody>${quantities}</tbody></table><div class="controls">${params}</div></section><section class="slide"><span class="kicker">02 / OUTPUT</span><h2>Kết quả mô phỏng</h2><p class="muted">Thời gian: ${(s.time||[])[0]??0} → ${(s.time||[]).slice(-1)[0]??0} s</p>${values}</section>`;
                    </script></body></html>
                    """.formatted(payload);
            return html.getBytes(StandardCharsets.UTF_8);
        } catch (Exception exception) {
            throw ApiException.internal("Không thể xuất bản trình chiếu");
        }
    }

    /** The time series of a run: the legacy response fields when they hold samples, else the stored solver timeline. */
    record Series(List<Double> time, Map<String, List<Double>> values) { }

    private Series series(Simulation simulation, SimulationResponse response) {
        if (response.time() != null && !response.time().isEmpty())
            return new Series(response.time(), response.values() == null ? Map.of() : response.values());
        return simulationRunRepository.findFirstBySimulationIdOrderByCreatedAtDesc(simulation.getId())
                .map(run -> timelineSeries(run.getResult()))
                .orElseGet(() -> new Series(List.of(), Map.of()));
    }

    /** Reads simulationSpec.solverTimeline.frames ({t, values}) into one column per value key, null where a frame has no value. */
    static Series timelineSeries(JsonNode result) {
        JsonNode frames = result == null ? null : result.path("simulationSpec").path("solverTimeline").path("frames");
        if (frames == null || !frames.isArray() || frames.isEmpty()) return new Series(List.of(), Map.of());
        List<Double> time = new ArrayList<>();
        Map<String, List<Double>> values = new LinkedHashMap<>();
        for (JsonNode frame : frames) {
            int index = time.size();
            time.add(frame.path("t").asDouble());
            frame.path("values").fields().forEachRemaining(entry -> {
                if (!entry.getValue().isNumber()) return;
                List<Double> column = values.computeIfAbsent(entry.getKey(), key -> new ArrayList<>());
                while (column.size() < index) column.add(null);
                column.add(entry.getValue().asDouble());
            });
        }
        values.values().forEach(column -> { while (column.size() < time.size()) column.add(null); });
        return new Series(time, values);
    }

    private static Object cell(List<Double> column, int index) {
        Double value = column != null && index < column.size() ? column.get(index) : null;
        return value == null ? "" : value;
    }

    private ObjectNode simulationNode(Simulation simulation, SimulationResponse response) {
        ObjectNode node = objectMapper.valueToTree(response);
        Series series = series(simulation, response);
        node.set("time", objectMapper.valueToTree(series.time()));
        node.set("values", objectMapper.valueToTree(series.values()));
        return node;
    }

    /**
     * The inputs the saved run was played with: the problem's parameters, each at the value the teacher saved
     * (savedParameters) when they moved its slider before saving, with the problem's own value kept beside it.
     */
    static List<SimulationPdfWriter.Input> inputs(JsonNode raw) {
        if (raw == null) return List.of();
        JsonNode declared = raw.path("parameters").isArray() ? raw.path("parameters") : raw.path("simulationSpec").path("parameters");
        JsonNode saved = raw.path("savedParameters");
        List<SimulationPdfWriter.Input> inputs = new ArrayList<>();
        for (JsonNode parameter : declared) {
            String name = parameter.path("name").asText("");
            if (name.isEmpty() || !parameter.path("value").isNumber()) continue;
            double original = parameter.path("value").asDouble();
            double used = saved.path(name).isNumber() ? saved.path(name).asDouble() : original;
            inputs.add(new SimulationPdfWriter.Input(parameter.path("label").asText(name), parameter.path("unit").asText(""), used, original));
        }
        return inputs;
    }

    /** The Vietnamese name of the problem's topic, by its slug or code; the code itself if the catalogue lacks it. */
    private String topicName(String code) {
        if (code == null || code.isBlank()) return null;
        String slug = code.strip().toLowerCase(java.util.Locale.ROOT).replace('_', '-');
        return topicRepository.findBySlug(slug).map(topic -> topic.getName() == null ? null : topic.getName().vi())
                .filter(name -> name != null && !name.isBlank()).orElse(code);
    }

    private Simulation findSimulation(java.util.UUID specificationId, User user) {
        return simulationRepository.findByOwnerIdOrderByCreatedAtDesc(user.getId()).stream()
                .filter(item -> item.getSpecification().getId().equals(specificationId))
                .findFirst().orElseThrow(() -> ApiException.notFound("Không tìm thấy lượt chạy mô phỏng"));
    }

    private String resolveSchema(Specification specification) {
        if (specification.getSchemaId() != null && !specification.getSchemaId().isBlank())
            return specification.getSchemaId();
        throw ApiException.conflict("Đặc tả mô phỏng thiếu định danh mô hình");
    }
}

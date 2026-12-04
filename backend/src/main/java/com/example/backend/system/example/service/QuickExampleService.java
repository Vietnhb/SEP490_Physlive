package com.example.backend.system.example.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.physics.service.SchemaService;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * The quick examples of the simulation workspace ("Ví dụ mô tả nhanh"). The admin keeps them: at most four, each with
 * its topic and either a built-in drawing or a small picture of their own. Teachers read them.
 */
@Service
@RequiredArgsConstructor
public class QuickExampleService {
    public static final int MAX = 4;
    /** The drawings the workspace has built in (PhysicsGlyph). */
    public static final Set<String> GLYPHS = Set.of("pendulum", "braking", "projectile", "circuit");
    private static final int MAX_IMAGE_BYTES = 100 * 1024;
    private static final Set<String> IMAGE_TYPES = Set.of("image/png", "image/jpeg", "image/webp", "image/svg+xml");
    private static final String ID = "id";

    public record Example(UUID id, int position, String label, String text, String topic, String glyph, boolean hasImage, Instant updatedAt) { }
    public record Save(String label, String text, String topic, String glyph) { }
    public record Order(List<UUID> ids) { }
    public record Image(byte[] bytes, String type) { }
    public record Topic(String topic, String name) { }

    private final NamedParameterJdbcTemplate jdbc;
    private final CurrentUserService currentUser;
    private final SchemaService schemas;

    @Transactional(readOnly = true)
    public List<Example> list() {
        return jdbc.query("""
                SELECT id,position,label,text,topic,glyph,image IS NOT NULL AS has_image,updated_at FROM quick_examples
                ORDER BY position,updated_at LIMIT :max
                """, Map.of("max", MAX), (r, i) -> new Example(r.getObject(ID, UUID.class), r.getInt("position"), r.getString("label"),
                r.getString("text"), r.getString("topic"), r.getString("glyph"), r.getBoolean("has_image"),
                r.getTimestamp("updated_at").toInstant()));
    }

    /** The topics an example can name: those of the curriculum in use, one each. */
    @Transactional(readOnly = true)
    public List<Topic> topics() {
        Map<String, Topic> seen = new java.util.LinkedHashMap<>();
        for (var name : schemas.topicNames())
            if ("APPROVED".equals(String.valueOf(name.lifecycleStatus()))) seen.putIfAbsent(name.topic(), new Topic(name.topic(), name.name()));
        return seen.values().stream().sorted(java.util.Comparator.comparing(Topic::name)).toList();
    }

    @Transactional(readOnly = true)
    public Image image(UUID id) {
        return jdbc.query("SELECT image,image_type FROM quick_examples WHERE id=:id AND image IS NOT NULL", Map.of(ID, id),
                        (r, i) -> new Image(r.getBytes("image"), r.getString("image_type")))
                .stream().findFirst().orElseThrow(() -> ApiException.notFound("Ví dụ này không có ảnh."));
    }

    @Transactional
    public Example create(Save input) {
        Save clean = valid(input);
        Integer count = jdbc.queryForObject("SELECT count(*) FROM quick_examples", Map.of(), Integer.class);
        if (count != null && count >= MAX) throw ApiException.conflict("Chỉ có tối đa " + MAX + " ví dụ. Hãy sửa hoặc xoá một ví dụ có sẵn.");
        UUID id = UUID.randomUUID();
        Map<String, Object> p = params(clean);
        p.put(ID, id);
        jdbc.update("""
                INSERT INTO quick_examples(id,position,label,text,topic,glyph,updated_by)
                VALUES(:id,(SELECT coalesce(max(position),0)+1 FROM quick_examples),:label,:text,:topic,:glyph,:by)
                """, p);
        return find(id);
    }

    @Transactional
    public Example update(UUID id, Save input) {
        Map<String, Object> p = params(valid(input));
        p.put(ID, id);
        if (jdbc.update("UPDATE quick_examples SET label=:label,text=:text,topic=:topic,glyph=:glyph,updated_by=:by,updated_at=now() WHERE id=:id", p) == 0)
            throw ApiException.notFound("Không tìm thấy ví dụ.");
        return find(id);
    }

    @Transactional
    public void delete(UUID id) {
        if (jdbc.update("DELETE FROM quick_examples WHERE id=:id", Map.of(ID, id)) == 0) throw ApiException.notFound("Không tìm thấy ví dụ.");
    }

    /** The order teachers see them in: the ids, first to last. */
    @Transactional
    public List<Example> reorder(Order order) {
        List<Example> all = list();
        if (order == null || order.ids() == null || order.ids().size() != all.size()
                || !Set.copyOf(order.ids()).equals(Set.copyOf(all.stream().map(Example::id).toList())))
            throw ApiException.badRequest("Thứ tự ví dụ không khớp với danh sách hiện có.");
        for (int i = 0; i < order.ids().size(); i++)
            jdbc.update("UPDATE quick_examples SET position=:position WHERE id=:id", Map.of(ID, order.ids().get(i), "position", i + 1));
        return list();
    }

    /** A small picture shown instead of the built-in drawing (PNG, JPEG, WebP or SVG, at most 100 KB). */
    @Transactional
    public Example putImage(UUID id, MultipartFile file) {
        if (file == null || file.isEmpty()) throw ApiException.badRequest("Chưa chọn ảnh.");
        if (file.getSize() > MAX_IMAGE_BYTES) throw ApiException.badRequest("Ảnh tối đa 100 KB.");
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException unreadable) {
            throw ApiException.badRequest("Không đọc được ảnh.");
        }
        String type = sniff(bytes);
        if (type == null || !IMAGE_TYPES.contains(type)) throw ApiException.unsupportedMedia("Chỉ nhận ảnh PNG, JPEG, WebP hoặc SVG.");
        Map<String, Object> p = new HashMap<>();
        p.put(ID, id);
        p.put("image", bytes);
        p.put("type", type);
        p.put("by", currentUser.requireCurrentUser().getId());
        if (jdbc.update("UPDATE quick_examples SET image=:image,image_type=:type,updated_by=:by,updated_at=now() WHERE id=:id", p) == 0)
            throw ApiException.notFound("Không tìm thấy ví dụ.");
        return find(id);
    }

    @Transactional
    public Example removeImage(UUID id) {
        Map<String, Object> p = new HashMap<>();
        p.put(ID, id);
        p.put("by", currentUser.requireCurrentUser().getId());
        if (jdbc.update("UPDATE quick_examples SET image=NULL,image_type=NULL,updated_by=:by,updated_at=now() WHERE id=:id", p) == 0)
            throw ApiException.notFound("Không tìm thấy ví dụ.");
        return find(id);
    }

    /** What the bytes are, not what the upload says they are. */
    static String sniff(byte[] b) {
        if (b.length > 8 && (b[0] & 0xff) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return "image/png";
        if (b.length > 3 && (b[0] & 0xff) == 0xff && (b[1] & 0xff) == 0xd8 && (b[2] & 0xff) == 0xff) return "image/jpeg";
        if (b.length > 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        String head = new String(b, 0, Math.min(b.length, 1024), StandardCharsets.UTF_8).toLowerCase(Locale.ROOT);
        if (head.contains("<svg")) return "image/svg+xml";
        return null;
    }

    private Example find(UUID id) {
        return list().stream().filter(example -> example.id().equals(id)).findFirst()
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy ví dụ."));
    }

    private Map<String, Object> params(Save clean) {
        Map<String, Object> p = new HashMap<>();
        p.put("label", clean.label());
        p.put("text", clean.text());
        p.put("topic", clean.topic());
        p.put("glyph", clean.glyph());
        p.put("by", currentUser.requireCurrentUser().getId());
        return p;
    }

    private Save valid(Save input) {
        if (input == null) throw ApiException.badRequest("Thiếu nội dung ví dụ.");
        String label = trim(input.label());
        String text = trim(input.text());
        if (label == null || label.length() > 80) throw ApiException.badRequest("Tên ví dụ bắt buộc, tối đa 80 ký tự.");
        if (text == null || text.length() > 1500) throw ApiException.badRequest("Mô tả bắt buộc, tối đa 1.500 ký tự.");
        String topic = trim(input.topic());
        if (topic != null && schemas.topicNames().stream().noneMatch(name -> name.topic().equalsIgnoreCase(topic)))
            throw ApiException.badRequest("Chủ đề không có trong chương trình.");
        String glyph = trim(input.glyph());
        if (glyph != null && !GLYPHS.contains(glyph)) throw ApiException.badRequest("Hình vẽ không hợp lệ.");
        return new Save(label, text, topic == null ? null : topic.toUpperCase(Locale.ROOT), glyph);
    }

    private static String trim(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}

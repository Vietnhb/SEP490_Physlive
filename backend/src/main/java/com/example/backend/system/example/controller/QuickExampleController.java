package com.example.backend.system.example.controller;

import com.example.backend.system.example.service.QuickExampleService;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** The workspace's quick examples: read by every signed-in account, kept by the admin. */
@RestController
@RequiredArgsConstructor
public class QuickExampleController {
    private static final String ADMIN = "/api/admin/quick-examples";
    private final QuickExampleService service;

    @GetMapping("/api/quick-examples")
    public List<QuickExampleService.Example> list() { return service.list(); }

    /** The picture of an example; read by plain image tags, so it needs no session (the URL carries a version). */
    @GetMapping("/api/quick-examples/{id}/image")
    public ResponseEntity<byte[]> image(@PathVariable UUID id) {
        QuickExampleService.Image image = service.image(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.type()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic())
                // an uploaded SVG opened on its own runs nothing
                .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
                .header("X-Content-Type-Options", "nosniff")
                .body(image.bytes());
    }

    @GetMapping(ADMIN)
    public List<QuickExampleService.Example> adminList() { return service.list(); }

    @GetMapping(ADMIN + "/topics")
    public List<QuickExampleService.Topic> topics() { return service.topics(); }

    @PostMapping(ADMIN)
    @ResponseStatus(HttpStatus.CREATED)
    public QuickExampleService.Example create(@RequestBody QuickExampleService.Save input) { return service.create(input); }

    @PutMapping(ADMIN + "/{id}")
    public QuickExampleService.Example update(@PathVariable UUID id, @RequestBody QuickExampleService.Save input) { return service.update(id, input); }

    @DeleteMapping(ADMIN + "/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id) { service.delete(id); }

    @PutMapping(ADMIN + "/order")
    public List<QuickExampleService.Example> reorder(@RequestBody QuickExampleService.Order order) { return service.reorder(order); }

    @PutMapping(value = ADMIN + "/{id}/image", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public QuickExampleService.Example putImage(@PathVariable UUID id, @RequestPart("file") MultipartFile file) { return service.putImage(id, file); }

    @DeleteMapping(ADMIN + "/{id}/image")
    public QuickExampleService.Example removeImage(@PathVariable UUID id) { return service.removeImage(id); }
}

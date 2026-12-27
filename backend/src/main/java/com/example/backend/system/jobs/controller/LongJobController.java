package com.example.backend.system.jobs.controller;

import com.example.backend.system.jobs.service.LongJobs;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** Long work a page started and may come back to; each person sees only their own. */
@RestController
@RequestMapping("/api/jobs")
@RequiredArgsConstructor
public class LongJobController {
    private final LongJobs jobs;

    @GetMapping("/latest")
    public ResponseEntity<ObjectNode> latest(@RequestParam String kind) {
        return jobs.latest(kind).map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    @GetMapping("/{id}")
    public ObjectNode state(@PathVariable UUID id) { return jobs.state(id); }

    @GetMapping(path = "/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter watch(@PathVariable UUID id) { return jobs.watch(id); }

    @PostMapping("/{id}/taken")
    public ResponseEntity<Void> taken(@PathVariable UUID id) {
        jobs.taken(id);
        return ResponseEntity.noContent().build();
    }
}

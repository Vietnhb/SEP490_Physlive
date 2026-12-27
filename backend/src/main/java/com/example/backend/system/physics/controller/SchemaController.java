package com.example.backend.system.physics.controller;

import com.example.backend.system.physics.dto.SchemaContracts;
import com.example.backend.system.physics.service.SchemaService;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/schemas")
@RequiredArgsConstructor
public class SchemaController {
    private final SchemaService schemaService;

    /** Topic code → name only (a few KB), for screens that just label topics. */
    @GetMapping("/topic-names")
    public List<SchemaContracts.TopicName> topicNames() {
        return schemaService.topicNames();
    }

    /** Quantity key → label only, for screens that just label quantities. */
    @GetMapping("/quantity-labels")
    public List<SchemaContracts.QuantityLabel> quantityLabels() {
        return schemaService.quantityLabels();
    }

    @PostMapping
    public ResponseEntity<SchemaContracts.Response> create(@Valid @RequestBody SchemaContracts.Request request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(SchemaContracts.Response.from(schemaService.create(request)));
    }
}

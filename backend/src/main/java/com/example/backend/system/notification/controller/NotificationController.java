package com.example.backend.system.notification.controller;

import com.example.backend.system.notification.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The bell every signed-in account has, on the web and in the mobile app alike. */
@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
public class NotificationController {
    private final NotificationService service;

    @GetMapping
    public NotificationService.Feed feed() { return service.feed(); }

    @PostMapping("/read")
    public void read(@RequestBody NotificationService.Read input) { service.read(input); }

    @PostMapping("/read-all")
    public void readAll() { service.readAll(); }
}

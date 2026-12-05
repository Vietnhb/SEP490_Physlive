package com.example.backend.system.reviewer.controller;

import com.example.backend.system.simulation.service.SimulationRecheckService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Lets a reviewer or manager check every saved simulation again now; it also runs by itself after each decision. */
@RestController
@RequestMapping("/api/reviewer/simulations")
@RequiredArgsConstructor
public class ReviewerRecheckController {
    private final SimulationRecheckService recheck;

    @PostMapping("/recheck")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void recheck() {
        recheck.request("Kiểm duyệt viên cho kiểm lại các mô phỏng đã lưu");
    }
}

package com.example.backend.security;

import com.example.backend.exception.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/** Every list takes the same page, page size and search text, so they are checked once, before any list reads them. */
@Component
public class ListParametersInterceptor implements HandlerInterceptor {
    private static final int LONGEST_SEARCH = 160;
    private static final int LARGEST_PAGE = 100;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        for (String name : List.of("query", "q")) {
            String text = request.getParameter(name);
            if (text != null && text.length() > LONGEST_SEARCH)
                throw ApiException.badRequest("Từ khóa tìm kiếm tối đa " + LONGEST_SEARCH + " ký tự.");
        }
        if (outside(request.getParameter("page"), 0, Integer.MAX_VALUE) || outside(request.getParameter("size"), 1, LARGEST_PAGE))
            throw ApiException.badRequest("Trang cần xem không hợp lệ (mỗi trang từ 1 đến " + LARGEST_PAGE + " dòng).");
        return true;
    }

    private static boolean outside(String value, int least, int most) {
        if (value == null || value.isBlank()) return false;
        try {
            int number = Integer.parseInt(value.trim());
            return number < least || number > most;
        } catch (NumberFormatException notANumber) {
            return true;
        }
    }
}

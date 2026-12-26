package com.example.backend.config;

import com.example.backend.security.AccountCapabilityInterceptor;
import com.example.backend.security.ListParametersInterceptor;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@RequiredArgsConstructor
public class AccountCapabilityConfig implements WebMvcConfigurer {
    private final AccountCapabilityInterceptor interceptor;
    private final ListParametersInterceptor listParameters;
    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(listParameters);
        registry.addInterceptor(interceptor).addPathPatterns(AccountCapabilityInterceptor.PATHS);
    }
}

package com.example.backend.system.reviewer.service;

import com.example.backend.exception.ApiException;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.Set;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Where a reviewer's own AI is reached. The server makes the call, so an address inside the server's own network would
 * let a reviewer read what only the server can. On a developer's machine, where the reviewer sits at the server, a
 * model running on that machine may be used.
 */
public final class AiAddress {
    private AiAddress() { }

    public static URI require(String written) {
        URI address;
        try {
            address = URI.create(written.trim());
        } catch (IllegalArgumentException malformed) {
            throw ApiException.badRequest("Base URL không hợp lệ");
        }
        if (address.getHost() == null || address.getUserInfo() != null || !Set.of("http", "https").contains(String.valueOf(address.getScheme())))
            throw ApiException.badRequest("Base URL phải là địa chỉ HTTP/HTTPS hợp lệ");
        try {
            for (InetAddress target : InetAddress.getAllByName(address.getHost()))
                if (inside(target) && !atTheServer())
                    throw ApiException.badRequest("Base URL trỏ vào mạng nội bộ của máy chủ nên không dùng được. Hãy nhập địa chỉ công khai của nhà cung cấp AI.");
        } catch (UnknownHostException unknown) {
            throw ApiException.badRequest("Không tìm thấy máy chủ " + address.getHost() + ". Vui lòng kiểm tra lại Base URL.");
        }
        return address;
    }

    private static boolean inside(InetAddress target) {
        byte[] bytes = target.getAddress();
        boolean uniqueLocal = bytes.length == 16 && (bytes[0] & 0xfe) == 0xfc;
        boolean carrier = bytes.length == 4 && bytes[0] == 100 && (bytes[1] & 0xc0) == 64;
        return target.isAnyLocalAddress() || target.isLoopbackAddress() || target.isLinkLocalAddress()
                || target.isSiteLocalAddress() || target.isMulticastAddress() || uniqueLocal || carrier;
    }

    private static boolean atTheServer() {
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes)) return false;
        try {
            return InetAddress.getByName(attributes.getRequest().getRemoteAddr()).isLoopbackAddress();
        } catch (UnknownHostException unknown) {
            return false;
        }
    }
}

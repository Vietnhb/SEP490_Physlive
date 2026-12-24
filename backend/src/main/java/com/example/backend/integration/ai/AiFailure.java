package com.example.backend.integration.ai;

import com.example.backend.exception.ApiException;
import org.springframework.http.HttpStatus;

/** A call to an AI provider that gave nothing to use, with the kind of failure: what to do next follows from it, not from the wording. */
public class AiFailure extends ApiException {
    public enum Kind {
        KEY_REFUSED, UNKNOWN_MODEL, REQUEST_REFUSED, OUT_OF_QUOTA, BUSY, PROVIDER_ERROR, UNREACHABLE,
        /** The answer stopped before its end. */
        CUT_SHORT,
        /** An answer came, but not in the form asked for. */
        BAD_ANSWER
    }

    private final Kind kind;

    private AiFailure(HttpStatus status, Kind kind, String message) {
        super(status, message);
        this.kind = kind;
    }

    public AiFailure(Kind kind, String message) { this(HttpStatus.BAD_GATEWAY, kind, message); }

    /** The provider is there but takes no more calls for now. */
    static AiFailure outOfQuota(String message) { return new AiFailure(HttpStatus.SERVICE_UNAVAILABLE, Kind.OUT_OF_QUOTA, message); }

    static AiFailure answered(int httpStatus) {
        return new AiFailure(kindOf(httpStatus), "Yêu cầu đến dịch vụ AI thất bại với mã HTTP " + httpStatus + ". Vui lòng thử lại.");
    }

    private static Kind kindOf(int httpStatus) {
        return switch (httpStatus) {
            case 401, 403 -> Kind.KEY_REFUSED;
            case 404 -> Kind.UNKNOWN_MODEL;
            case 400, 422 -> Kind.REQUEST_REFUSED;
            case 429 -> Kind.OUT_OF_QUOTA;
            case 503, 529 -> Kind.BUSY;
            default -> Kind.PROVIDER_ERROR;
        };
    }

    public Kind kind() { return kind; }
}

package com.example.backend.base.web.controller;

import com.example.backend.base.web.dto.ErrorResponse;
import com.example.backend.exception.ApiException;
import com.example.backend.exception.CanonicalContractException;
import com.example.backend.exception.OutputContractException;
import com.example.backend.exception.PhysicsDomainException;
import com.example.backend.exception.SchemaCompilationException;
import com.example.backend.exception.SchemaRoutingException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {
    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ErrorResponse> handleApiException(ApiException ex) {
        ErrorResponse error = new ErrorResponse(ex.getStatus().value(), ex.getMessage(), ex.getCode(), ex.getStep());
        return ResponseEntity.status(ex.getStatus()).body(error);
    }

    @ExceptionHandler(CanonicalContractException.class)
    public ResponseEntity<ErrorResponse> handleCanonicalContract(CanonicalContractException ex) {
        log.warn("Invalid canonical contract", ex);
        return ResponseEntity.unprocessableEntity().body(new ErrorResponse(422, "Dữ liệu mô phỏng không đúng định dạng. Vui lòng kiểm tra lại đầu vào."));
    }

    /** Invalid server-owned schema data is an internal configuration error. */
    @ExceptionHandler(SchemaCompilationException.class)
    public ResponseEntity<ErrorResponse> handleSchemaCompilation(SchemaCompilationException ex) {
        log.error("Invalid schema configuration", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(new ErrorResponse(500, "Cấu hình mô hình không hợp lệ. Vui lòng liên hệ quản trị viên."));
    }

    /** Routing found no eligible candidate; the problem needs more information or human selection. */
    @ExceptionHandler(SchemaRoutingException.class)
    public ResponseEntity<ErrorResponse> handleSchemaRouting(SchemaRoutingException ex) {
        log.warn("Schema routing failed", ex);
        return ResponseEntity.unprocessableEntity().body(new ErrorResponse(422, "Chưa tìm được mô hình phù hợp. Vui lòng bổ sung mô tả hoặc chọn lại chủ đề."));
    }

    /** A request quantity falls outside a model's physical domain. */
    @ExceptionHandler(PhysicsDomainException.class)
    public ResponseEntity<ErrorResponse> handlePhysicsDomain(PhysicsDomainException ex) {
        log.warn("Invalid physics input", ex);
        return ResponseEntity.unprocessableEntity().body(new ErrorResponse(422, "Thông số nằm ngoài phạm vi tính toán của mô hình. Vui lòng kiểm tra lại giá trị và đơn vị."));
    }

    /** Solver-generated output violating its pinned contract is an internal solver defect. */
    @ExceptionHandler(OutputContractException.class)
    public ResponseEntity<ErrorResponse> handleOutputContract(OutputContractException ex) {
        log.error("Invalid solver output", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(new ErrorResponse(500, "Kết quả tính toán mô phỏng không hợp lệ. Vui lòng thử lại sau."));
    }

    /** What people call the fields of the request forms; a field not listed is reported by its message alone. */
    private static final java.util.Map<String, String> FIELD_LABELS = java.util.Map.ofEntries(
            java.util.Map.entry("email", "Email"), java.util.Map.entry("password", "Mật khẩu"),
            java.util.Map.entry("currentPassword", "Mật khẩu hiện tại"), java.util.Map.entry("newPassword", "Mật khẩu mới"),
            java.util.Map.entry("fullName", "Họ và tên"), java.util.Map.entry("phoneNumber", "Số điện thoại"),
            java.util.Map.entry("schoolName", "Tên trường"), java.util.Map.entry("schoolCode", "Mã trường"),
            java.util.Map.entry("address", "Địa chỉ"), java.util.Map.entry("planCode", "Gói"),
            java.util.Map.entry("dateOfBirth", "Ngày sinh"), java.util.Map.entry("reason", "Lý do"),
            java.util.Map.entry("title", "Tiêu đề"), java.util.Map.entry("description", "Mô tả"),
            java.util.Map.entry("name", "Tên"), java.util.Map.entry("comment", "Nhận xét"),
            java.util.Map.entry("feedback", "Nhận xét"), java.util.Map.entry("score", "Điểm"),
            java.util.Map.entry("maxScore", "Điểm tối đa"), java.util.Map.entry("conclusion", "Kết luận"),
            java.util.Map.entry("answerText", "Câu trả lời"), java.util.Map.entry("questions", "Đề bài"),
            java.util.Map.entry("studentIds", "Học sinh nhận bài"), java.util.Map.entry("libraryItemId", "Mô phỏng"),
            java.util.Map.entry("content", "Nội dung"), java.util.Map.entry("message", "Nội dung"),
            java.util.Map.entry("subject", "Chủ đề"), java.util.Map.entry("topic", "Chủ đề"),
            java.util.Map.entry("schemaId", "Mã chủ đề"), java.util.Map.entry("version", "Phiên bản"),
            java.util.Map.entry("role", "Vai trò"), java.util.Map.entry("folderId", "Thư mục"),
            java.util.Map.entry("avatarUrl", "Ảnh đại diện"), java.util.Map.entry("teacherId", "Giáo viên"),
            java.util.Map.entry("studentId", "Học sinh"), java.util.Map.entry("sortOrder", "Thứ tự"),
            java.util.Map.entry("lessonId", "Bài học"), java.util.Map.entry("code", "Mã"), java.util.Map.entry("body", "Nội dung"),
            java.util.Map.entry("text", "Nội dung"), java.util.Map.entry("visibility", "Phạm vi chia sẻ"),
            java.util.Map.entry("vi", "Tên tiếng Việt"), java.util.Map.entry("en", "Tên tiếng Anh"),
            java.util.Map.entry("studentQuota", "Số học sinh tối đa"), java.util.Map.entry("monthlyTokenQuota", "Hạn mức token mỗi tháng"),
            java.util.Map.entry("annualPriceVnd", "Giá theo năm"), java.util.Map.entry("expectedAmountVnd", "Số tiền"),
            java.util.Map.entry("status", "Trạng thái"), java.util.Map.entry("active", "Trạng thái hoạt động"),
            java.util.Map.entry("slug", "Mã định danh"), java.util.Map.entry("schoolYear", "Năm học"),
            java.util.Map.entry("gradeLevel", "Khối lớp"), java.util.Map.entry("response", "Phản hồi"),
            java.util.Map.entry("recognizedText", "Văn bản nhận dạng"), java.util.Map.entry("correctedText", "Văn bản đã sửa"),
            java.util.Map.entry("simulation", "Mô phỏng"), java.util.Map.entry("simulationId", "Mô phỏng"),
            java.util.Map.entry("assignmentId", "Bài tập"), java.util.Map.entry("predictions", "Bài làm"),
            java.util.Map.entry("parameters", "Thông số"), java.util.Map.entry("adjustableParams", "Thông số"),
            java.util.Map.entry("personalization", "Đề riêng"), java.util.Map.entry("intent", "Mục đích"),
            java.util.Map.entry("action", "Thao tác"), java.util.Map.entry("resolutionNote", "Lý do xử lý"),
            java.util.Map.entry("newPasswordConfirmation", "Xác nhận mật khẩu"), java.util.Map.entry("planChoice", "Gói"));

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidation(MethodArgumentNotValidException ex) {
        // every wrong field at once, each by the name the form shows (never the code's field name)
        String message = ex.getBindingResult().getFieldErrors().stream()
                .sorted(java.util.Comparator.comparing(org.springframework.validation.FieldError::getField))
                .map(error -> {
                    String text = error.getDefaultMessage();
                    // a length limit on text reads as characters, not as the generic "length or count"
                    if ("Size".equals(error.getCode()) && error.getRejectedValue() instanceof CharSequence && text != null)
                        text = text.replaceFirst("^Độ dài hoặc số lượng phải từ (\\d+) đến (\\d+)$", "Phải có từ $1 đến $2 ký tự");
                    String label = labelOf(error.getField());
                    return label == null ? text : label + ": " + lowerFirst(text);
                })
                .distinct().limit(4)
                .collect(java.util.stream.Collectors.joining("; "));
        return ResponseEntity.badRequest().body(new ErrorResponse(400, message.isBlank() ? "Dữ liệu yêu cầu không hợp lệ" : message));
    }

    /** The form's name for a field; a nested one (students[2].email) goes by its last part. Null for an internal field. */
    private static String labelOf(String field) {
        if (field == null) return null;
        String last = field.replaceAll("\\[[^]]*]", "");
        last = last.substring(last.lastIndexOf('.') + 1);
        return FIELD_LABELS.get(last);
    }

    private static String lowerFirst(String text) {
        return text == null || text.isEmpty() ? "" : text.substring(0, 1).toLowerCase(java.util.Locale.forLanguageTag("vi")) + text.substring(1);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorResponse> handleMalformedJson(HttpMessageNotReadableException ex) {
        return ResponseEntity.badRequest().body(new ErrorResponse(400, "Nội dung yêu cầu không hợp lệ"));
    }

    /** A missing or malformed query, path or form parameter is the caller's mistake, not a server failure. */
    @ExceptionHandler({MissingServletRequestParameterException.class, MissingServletRequestPartException.class,
            MethodArgumentTypeMismatchException.class})
    public ResponseEntity<ErrorResponse> handleBadParameter(Exception ex) {
        return ResponseEntity.badRequest().body(new ErrorResponse(400, "Tham số yêu cầu không hợp lệ"));
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ErrorResponse> handleUnknownPath(NoResourceFoundException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ErrorResponse(404, "Không tìm thấy địa chỉ yêu cầu"));
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleWrongMethod(HttpRequestMethodNotSupportedException ex) {
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED).body(new ErrorResponse(405, "Phương thức yêu cầu không được hỗ trợ"));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleWrongMediaType(HttpMediaTypeNotSupportedException ex) {
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE).body(new ErrorResponse(415, "Định dạng nội dung không được hỗ trợ"));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> handleConflict(DataIntegrityViolationException ex) {
        String detail = ex.getMostSpecificCause() == null ? "" : ex.getMostSpecificCause().getMessage();
        log.warn("Data integrity conflict: {}", detail);
        if (detail != null && detail.contains("value too long"))
            return ResponseEntity.badRequest().body(new ErrorResponse(400, "Có ô nhập dài quá mức cho phép. Vui lòng rút gọn rồi lưu lại."));
        String message = conflictMessage(detail);
        return ResponseEntity.status(409).body(new ErrorResponse(409, message));
    }

    @ExceptionHandler({ObjectOptimisticLockingFailureException.class,
            jakarta.persistence.OptimisticLockException.class})
    public ResponseEntity<ErrorResponse> handleOptimisticConflict(Exception ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new ErrorResponse(409, "Bản ghi vừa được người kiểm duyệt khác thay đổi; vui lòng tải lại."));
    }

    private String conflictMessage(String detail) {
        String normalized = detail == null ? "" : detail.toLowerCase(java.util.Locale.ROOT);
        if (normalized.contains("users_email_key")) return "Email đã tồn tại";
        if (normalized.contains("schools_code_key")) return "Mã trường đã tồn tại";
        if (normalized.contains("schools_name_key")) return "Tên trường đã tồn tại";
        if (normalized.contains("idx_one_school_manager_per_school"))
            return "Trường này đã có quản lý trường đang hoạt động";
        if (normalized.contains("idx_active_enrollment_per_year"))
            return "Học sinh đã thuộc một lớp đang hoạt động trong năm học này";
        if (normalized.contains("unique_active_enrollment_per_year"))
            return "Học sinh đã thuộc một lớp trong năm học này";
        if (normalized.contains("check_role_school_consistency") || normalized.contains("user role and school"))
            return "Vai trò và trường của tài khoản không hợp lệ";
        return "Dữ liệu đã tồn tại hoặc đang được sử dụng";
    }

    /**
     * The browser closed the connection: the page was left, or a newer read replaced this one. There is nobody to answer,
     * and it is not a server failure. An event stream whose reader left comes back here as a failed write of its own.
     */
    @ExceptionHandler(java.io.IOException.class)
    public ResponseEntity<ErrorResponse> handleInputOutput(java.io.IOException ex, HttpServletRequest request) {
        boolean readerLeft = ex instanceof org.springframework.web.context.request.async.AsyncRequestNotUsableException
                || request.getDispatcherType() == jakarta.servlet.DispatcherType.ASYNC;
        if (!readerLeft) return handleAllException(ex, request);
        log.debug("The client left {} {}: {}", request.getMethod(), request.getRequestURI(), ex.getMessage());
        return null;
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleAllException(Exception ex, HttpServletRequest request) {
        log.error("Unhandled error for {} {}", request.getMethod(), request.getRequestURI(), ex);
        ErrorResponse error = new ErrorResponse(500, "Máy chủ gặp lỗi. Vui lòng thử lại sau");
        return ResponseEntity.status(500).body(error);
    }

    @ExceptionHandler(org.springframework.security.access.AccessDeniedException.class)
    public ResponseEntity<ErrorResponse> handleForbidden(org.springframework.security.access.AccessDeniedException ex) {
        return ResponseEntity.status(403).body(new ErrorResponse(403, "Bạn không có quyền thực hiện thao tác này"));
    }
}

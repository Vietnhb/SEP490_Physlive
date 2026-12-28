type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const isField = (target: EventTarget | null): target is Field =>
  target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;

/** What is wrong with a field, in the words of this site. */
function reason(field: Field): string {
  const state = field.validity;
  const type = field instanceof HTMLInputElement ? field.type : "";
  if (state.valueMissing) {
    if (type === "checkbox") return "Hãy đánh dấu vào ô này.";
    return type === "radio" || type === "file" || field instanceof HTMLSelectElement ? "Hãy chọn một mục." : "Hãy điền vào ô này.";
  }
  if (state.typeMismatch) return type === "email" ? "Nhập email đúng dạng, ví dụ ten@truong.edu.vn." : "Nhập địa chỉ đúng dạng, ví dụ https://truong.edu.vn.";
  if (field instanceof HTMLSelectElement) return "Giá trị chưa hợp lệ.";
  if (state.tooShort) return `Cần ít nhất ${field.minLength} ký tự, hiện có ${field.value.length}.`;
  if (state.tooLong) return `Tối đa ${field.maxLength} ký tự, hiện có ${field.value.length}.`;
  if (field instanceof HTMLTextAreaElement) return "Giá trị chưa hợp lệ.";
  if (state.rangeUnderflow) return `Giá trị nhỏ nhất là ${Number(field.min).toLocaleString("vi-VN")}.`;
  if (state.rangeOverflow) return `Giá trị lớn nhất là ${Number(field.max).toLocaleString("vi-VN")}.`;
  if (state.stepMismatch) return "Giá trị chưa đúng bước nhập của ô này.";
  if (state.badInput) return "Hãy nhập một số.";
  if (state.patternMismatch) return field.title || "Giá trị chưa đúng dạng yêu cầu.";
  return "Giá trị chưa hợp lệ.";
}

/**
 * The browser writes its own notes on a wrong field in the language of the browser, so a reader whose browser is in
 * English got English notes on a Vietnamese page. A field that already carries a note of its own keeps it.
 */
export function speakVietnameseOnFields(root: Document = document) {
  const ours = new Set<Field>();
  const forget = (field: Field) => { if (ours.delete(field)) field.setCustomValidity(""); };
  root.addEventListener("invalid", event => {
    const field = event.target;
    if (!isField(field) || (field.validity.customError && !ours.has(field))) return;
    field.setCustomValidity("");
    if (field.validity.valid) return;
    field.setCustomValidity(reason(field));
    ours.add(field);
  }, true);
  // the note is taken off before the field is looked at again
  for (const type of ["input", "change"]) root.addEventListener(type, event => { if (isField(event.target)) forget(event.target); }, true);
  root.addEventListener("click", () => ours.forEach(forget), true);
}

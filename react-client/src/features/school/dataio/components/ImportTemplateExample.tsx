import type { ImportKind } from "../api/importApi";
import s from "./SchoolBulkImport.module.css";
export default function ImportTemplateExample({ kind }: Readonly<{ kind: ImportKind }>) {
  const date = new Date();
  const year = date.getMonth() >= 7 ? date.getFullYear() : date.getFullYear() - 1;
  const schoolYear = `${year}-${year + 1}`;
  let sample: { headers: string[]; keys: string[]; rows: string[][]; };
  if (kind === "USERS") sample = {
    headers: ["Họ và tên", "Ngày sinh", "Email", "Mật khẩu ban đầu", "Vai trò", "Quyền trong trường"],
    keys: ["fullName", "dateOfBirth", "email", "initialPassword", "role", "permissions"],
    rows: [["Nguyễn Minh An", "15/09/2010", "minhan@example.edu.vn", "ChangeMe2026!", "STUDENT", ""], ["Trần Thu Hà", "23/04/1988", "thuha@example.edu.vn", "ChangeMe2026!", "STAFF", "TEACH"]],
  };
  else if (kind === "CLASSES") sample = {
    headers: ["Mã lớp", "Khối", "Năm học", "Môn học"], keys: ["classCode", "gradeLevel", "schoolYear", "subject"],
    rows: [["10A1", "10", schoolYear, "Vật lý"], ["11A1", "11", schoolYear, "Vật lý"]],
  };
  else sample = {
    headers: [kind === "ENROLLMENTS" ? "Email học sinh" : "Email giáo viên", "Mã lớp", "Năm học"],
    keys: [kind === "ENROLLMENTS" ? "studentEmail" : "teacherEmail", "classCode", "schoolYear"],
    rows: [[kind === "ENROLLMENTS" ? "minhan@example.edu.vn" : "giaovien@example.edu.vn", "10A1", schoolYear]],
  };
  return <section className={s.templateExample} aria-label="Ví dụ cấu trúc tệp nhập"><h3>Cấu trúc tệp mẫu</h3><p>{kind === "USERS" ? "Ngày sinh ghi ngày/tháng/năm. " : ""}Sửa bằng Excel nên dùng tệp mẫu .xlsx để tên không mất dấu.</p><div className={s.sampleScroll}><table><thead><tr>{sample.headers.map((header,i) => <th key={header}>{header}<small>{sample.keys[i]}</small></th>)}</tr></thead><tbody>{sample.rows.map((row,i) => <tr key={i} /* NOSONAR: fixed sample rows of the template, never reordered */>{row.map((value,j) => <td key={sample.headers[j]}>{value || <span className={s.sampleMuted}>trống</span>}</td>)}</tr>)}</tbody></table></div></section>;
}

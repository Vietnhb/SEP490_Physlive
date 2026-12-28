/** As much as the server takes in one upload. */
const MAX_MB = 10;

export const TOPIC_MATERIAL_HINT = `Hỗ trợ: .pdf, .docx, .txt, .md, .csv, .json, .png, .jpg, .webp (tối đa ${MAX_MB} MB)`;

/** Why this file cannot be sent, or null when it can. */
export const materialRefused = (file: File) => file.size > MAX_MB * 1024 * 1024
  ? `Tệp nặng ${(file.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB, tối đa ${MAX_MB} MB. Hãy tách riêng chương cần dùng rồi tải lên.` : null;

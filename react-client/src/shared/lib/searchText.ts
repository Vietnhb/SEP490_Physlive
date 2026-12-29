/** Text as a search compares it: "Đỗ Phương Đạt" becomes "do phuong dat". */
export const searchText = (value: string) =>
  value.toLocaleLowerCase("vi").normalize("NFD").replaceAll(/[\u0300-\u036f]/g, "").replaceAll("đ", "d");

/** Whether a text holds what was typed, with or without its Vietnamese accents. Nothing typed matches everything. */
export const matchesSearch = (text: string, typed: string) => searchText(text).includes(searchText(typed.trim()));

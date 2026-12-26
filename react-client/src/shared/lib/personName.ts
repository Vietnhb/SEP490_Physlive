/** The two letters that stand for a person without a photo: the last two words of a Vietnamese name. */
export const initialsOf = (name: string) => name.trim().split(/\s+/).slice(-2).map(part => part[0]).join("").toLocaleUpperCase("vi");

const givenName = (name: string) => name.trim().split(/\s+/).at(-1) ?? "";
/** The order of a Vietnamese class list: by given name, then by the whole name. */
export const byGivenName = (a: { fullName: string }, b: { fullName: string }) =>
  givenName(a.fullName).localeCompare(givenName(b.fullName), "vi") || a.fullName.localeCompare(b.fullName, "vi");

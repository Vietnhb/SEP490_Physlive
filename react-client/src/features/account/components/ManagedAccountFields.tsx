import DateField from "../../../shared/ui/DateField";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Avatar, Button, Callout, Checkbox, Dialog, Flex, Text, TextField } from "@radix-ui/themes";
import { UploadIcon } from "@radix-ui/react-icons";
import { resetManagedUserPassword } from "../api/userApi";
import type { User } from "../../../shared/auth/types";
import { apiMessage } from "../../../shared/lib/apiError";
import { missingPermission, type AccountDetails } from "../model/accountDetailsModel";
import { PERMISSION_HINTS, PERMISSION_LABELS, permissionsForRole, type PermissionCode } from "../../../shared/auth/permissions";
import { FormField } from "../../../shared/ui/ManagementUI";
import { initialsOf } from "../../../shared/lib/personName";
import { shrinkAvatar } from "../../../shared/lib/avatarImage";

const MAX_PICKED_IMAGE = 10 * 1024 * 1024;

type ProfileFieldProps = { value: AccountDetails; onChange: (value: Partial<AccountDetails>) => void; disabled?: boolean; idPrefix: string };

export function AccountBirthField({ value, onChange, disabled, idPrefix }: Readonly<ProfileFieldProps>) {
  const today = new Date();
  const maximumDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return <FormField label="Ngày sinh" htmlFor={`${idPrefix}-dob`}>
    <DateField radix="3" id={`${idPrefix}-dob`} name="dateOfBirth" min="1900-01-01" max={maximumDate} value={value.dateOfBirth} disabled={disabled} onChange={value => onChange({ dateOfBirth: value })} />
  </FormField>;
}

/** The person's photo, at the head of their form. */
export function AccountAvatarField({ value, onChange, name, disabled, idPrefix }: Readonly<ProfileFieldProps & { name: string }>) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState("");
  const [reading, setReading] = useState(false);
  const chooseImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setUploadError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > MAX_PICKED_IMAGE) {
      setUploadError("Chọn ảnh JPG, PNG hoặc WebP tối đa 10 MB."); return;
    }
    setReading(true);
    shrinkAvatar(file)
      .then(avatarUrl => onChange({ avatarUrl }))
      .catch(() => setUploadError("Không thể đọc ảnh. Vui lòng chọn lại."))
      .finally(() => setReading(false));
  };
  return <div style={{ display: "flex", alignItems: "center", gap: 16, gridColumn: "1 / -1" }}>
    <Avatar size="5" radius="full" src={value.avatarUrl || undefined} fallback={initialsOf(name) || "U"} />
    <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
      <Flex align="center" gap="4" wrap="wrap">
        <Button type="button" variant="surface" color="gray" disabled={disabled || reading} loading={reading} onClick={() => fileInput.current?.click()}><UploadIcon />{value.avatarUrl ? "Đổi ảnh" : "Tải ảnh đại diện"}</Button>
        {value.avatarUrl && <Button type="button" variant="ghost" color="gray" disabled={disabled || reading} onClick={() => onChange({ avatarUrl: "" })}>Xóa ảnh</Button>}
        <input ref={fileInput} id={`${idPrefix}-avatar`} aria-label="Tải ảnh đại diện" type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={disabled || reading} onChange={chooseImage} />
      </Flex>
      <Text size="1" color="gray">JPG, PNG hoặc WebP, tối đa 10 MB</Text>
      {uploadError && <Callout.Root size="1" color="red" role="alert"><Callout.Text>{uploadError}</Callout.Text></Callout.Root>}
    </div>
  </div>;
}

export function AccountPermissionFields({ role, value, onChange, disabled, idPrefix, problem }: Readonly<{
  /** Why the chosen permissions cannot be saved. */
  problem?: string;
  role: string; value: AccountDetails; onChange: (value: Partial<AccountDetails>) => void; disabled?: boolean; idPrefix: string;
}>) {
  const available = permissionsForRole(role).filter(code => code !== "TEACH");
  if (available.length === 0) return null;
  const toggle = (code: PermissionCode, checked: boolean) =>
    onChange({ permissions: checked ? [...value.permissions.filter(item => item !== code), code] : value.permissions.filter(item => item !== code) });
  return <fieldset id={`${idPrefix}-permissions`} style={{ display: "grid", gap: 12, gridColumn: "1 / -1", border: "1px solid var(--gray-5)", borderRadius: 10, padding: 16, margin: 0 }}>
    <Text asChild size="2" weight="medium"><legend>{role === "STAFF" ? "Quyền trong trường" : "Quyền reviewer"}</legend></Text>
    {available.map(code => <Text as="label" size="2" key={code}><Flex gap="2" align="center"><Checkbox checked={value.permissions.includes(code)} disabled={disabled} onCheckedChange={checked => toggle(code, checked === true)} /><span><strong>{PERMISSION_LABELS[code]}</strong> — {PERMISSION_HINTS[code]}</span></Flex></Text>)}
    {role === "REVIEWER" && <Text size="1" color="gray">Một reviewer có thể soạn chủ đề, kiểm duyệt hoặc cả hai.</Text>}
    {missingPermission(value, role) && <Text size="2" color="red" role="alert">Cần chọn ít nhất một quyền.</Text>}
    {problem && <Text size="2" color="red" role="alert">{problem}</Text>}
  </fieldset>;
}

export function ResetManagedPasswordDialog({ user, schoolId, onClose, onUpdated }: Readonly<{
  user: User | null; schoolId?: string; onClose: () => void; onUpdated: (user: User) => void;
}>) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const close = () => { if (busyRef.current) { return; } setPassword(""); setConfirmation(""); setError(""); onClose(); };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || busyRef.current) return;
    if (password !== confirmation) { setError("Hai mật khẩu chưa trùng khớp."); return; }
    busyRef.current = true; setBusy(true); setError("");
    try { const updated = await resetManagedUserPassword(user.id, password, schoolId); onUpdated(updated); }
    catch (err) { setError(apiMessage(err, "Không thể đặt lại mật khẩu.")); return; }
    finally { busyRef.current = false; setBusy(false); }
    close();
  };
  return <Dialog.Root open={Boolean(user)} onOpenChange={open => { if (!open) close(); }}><Dialog.Content maxWidth="440px" onEscapeKeyDown={event => { if (busyRef.current) event.preventDefault(); }} onInteractOutside={event => { if (busyRef.current) event.preventDefault(); }}>
    <Dialog.Title>Đặt lại mật khẩu</Dialog.Title>
    <Dialog.Description size="2" mb="4">{user?.email} phải đổi mật khẩu khi đăng nhập lần tiếp theo.</Dialog.Description>
    <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
      <Text as="label" size="2" weight="medium">Mật khẩu tạm thời<TextField.Root type="password" size="3" autoComplete="new-password" required minLength={8} maxLength={120} value={password} disabled={busy} onChange={event => setPassword(event.target.value)} mt="2" /></Text>
      <Text as="label" size="2" weight="medium">Nhập lại mật khẩu<TextField.Root type="password" size="3" autoComplete="new-password" required minLength={8} maxLength={120} value={confirmation} disabled={busy} onChange={event => setConfirmation(event.target.value)} mt="2" /></Text>
      {error && <Callout.Root size="1" color="red" role="alert"><Callout.Text>{error}</Callout.Text></Callout.Root>}
      <Flex justify="end" gap="3"><Button type="button" variant="soft" color="gray" disabled={busy} onClick={close}>Hủy</Button><Button type="submit" disabled={busy} loading={busy}>Đặt lại mật khẩu</Button></Flex>
    </form>
  </Dialog.Content></Dialog.Root>;
}
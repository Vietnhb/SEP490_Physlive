import { ShimmerRows } from "../../../shared/ui/Shimmer";
import { useState } from "react";
import { Button, Dialog, IconButton } from "@radix-ui/themes";
import { Cross2Icon } from "@radix-ui/react-icons";
import CustomerEmailPanel from "./CustomerEmailPanel";
import { useResource } from "../../../shared/hooks/operationsData";
import modal from "../../../shared/ui/ModalScroll.module.css";
import s from "./CustomerContactDialog.module.css";
import { LoadedValue } from "../../../shared/ui/LoadedContent";

type SchoolContact = { id: string; name: string; code: string; contactName: string | null; email: string | null; phone: string | null };

export default function CustomerContactDialog({ schoolId, onClose }: Readonly<{
  schoolId: string; onClose: () => void;
}>) {
  const [opener] = useState(() => document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const resource = useResource<SchoolContact>("/reports/customer-usage/" + schoolId + "/school");
  const school = resource.data;
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Content className={modal.dialog + " " + s.dialog} maxWidth="840px"
      onCloseAutoFocus={event => {
        if (opener?.isConnected) { event.preventDefault(); opener.focus({ preventScroll: true }); }
      }}>
      <header className={s.header}>
        <div><Dialog.Title mb="1">Nhật ký email của trường</Dialog.Title>
          <Dialog.Description>{school?.name || "Thông tin trường và lịch sử email"}</Dialog.Description></div>
        <IconButton variant="soft" color="gray" aria-label="Đóng nhật ký" onClick={onClose}><Cross2Icon /></IconButton>
      </header>
      <div className={modal.body}>
        {resource.error && <p role="alert" className={s.error}>{resource.error}</p>}
        <LoadedValue loading={Boolean(resource.loading)} value={school} loadingView={<ShimmerRows rows={4} label="Đang tải thông tin liên hệ…" />} emptyView={<Button onClick={() => void resource.refresh()}>Thử lại</Button>}>{info => <>
            <section className={s.info}>
              <div><small>Người phụ trách</small><strong>{info.contactName || "Chưa cập nhật"}</strong><span>{info.code}</span></div>
              <div><small>Email liên hệ</small><strong>{info.email || "Chưa cập nhật"}</strong>
                {info.email?.toLowerCase().endsWith(".invalid") && <span>Email dữ liệu demo</span>}</div>
              <div><small>Số điện thoại</small><strong>{info.phone || "Chưa cập nhật"}</strong></div>
            </section>
            <CustomerEmailPanel schoolId={schoolId} />
          </>}</LoadedValue>
      </div>
      <footer className={s.footer}><Button variant="soft" onClick={onClose}>Đóng</Button></footer>
    </Dialog.Content>
  </Dialog.Root>;
}

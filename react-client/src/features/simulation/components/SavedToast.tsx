import { NoticeToast } from "../../../shared/ui/NoticeToast";

const SAVED = "Đã lưu: ";

/** Says a simulation was saved, and which one. */
export default function SavedToast({ message, onClose }: Readonly<{ message: string; onClose: () => void }>) {
  return message.startsWith(SAVED)
    ? <NoticeToast message="Đã lưu vào thư viện" drawing="pendulum" detail={message.slice(SAVED.length)} onDismiss={onClose} duration={5000} />
    : <NoticeToast message={message} onDismiss={onClose} duration={5000} />;
}

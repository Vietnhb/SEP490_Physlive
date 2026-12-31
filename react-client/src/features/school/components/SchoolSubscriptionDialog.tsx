import { ShimmerRows } from "../../../shared/ui/Shimmer";
import { useEffect, useState } from "react";
import { Badge, Button, Dialog, Flex } from "@radix-ui/themes";
import { schoolSubscription, type SchoolSubscription } from "../api/schoolApi";
import { apiMessage } from "../../../shared/lib/apiError";
import modal from "../../../shared/ui/ModalScroll.module.css";
import s from "./SchoolSubscriptionDialog.module.css";
import { SUBSCRIPTION_STATUS } from "../model/schoolSubscription";

type Props = { schoolId: string | null; onClose: () => void };
const dateLabel = (date?: string | null) => date ? date.split("-").reverse().join("/") : "Chưa thiết lập";
const quotaLabel = (used: number, quota?: number | null) => `${used.toLocaleString("vi-VN")} / ${quota == null ? "Không giới hạn" : quota.toLocaleString("vi-VN")}`;

/** How much of a shared allowance is gone; without a limit there is nothing to fill. */
function Usage({ label, used, quota }: Readonly<{ label: string; used: number; quota?: number | null }>) {
  const share = quota ? Math.min(100, used / quota * 100) : 0;
  return <div className={s.usage}><span>{label}</span><strong>{quotaLabel(used, quota)}</strong>
    {quota != null && <span className={s.track}><i data-full={share >= 90 || undefined} style={{ width: `${share}%` }} /></span>}</div>;
}

export default function SchoolSubscriptionDialog({ schoolId, onClose }: Readonly<Props>) {
  const [data, setData] = useState<SchoolSubscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!schoolId) return;
    let active = true;
    void schoolSubscription(schoolId).then(result => { if (active) setData(result); })
      .catch(err => { if (active) setError(apiMessage(err, "Không thể tải thông tin gói của trường.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [schoolId, revision]);
  const renderLoading = () => {
    if (loading) return <ShimmerRows rows={5} rowHeight={52} label="Đang tải thông tin gói…" />;
    if (error) return <div role="alert"><p>{error}</p><Button variant="soft" onClick={() => { setLoading(true); setError(""); setRevision(value => value + 1); }}>Thử lại</Button></div>;
    return data && <>
          <div className={s.plan}><strong>{data.planName || data.school.planCode || "Chưa mua gói"}</strong><Badge color={SUBSCRIPTION_STATUS[data.school.subscriptionStatus ?? "UNKNOWN"].color}>{SUBSCRIPTION_STATUS[data.school.subscriptionStatus ?? "UNKNOWN"].label}</Badge></div>
          <Usage label="Học sinh đang hoạt động" used={data.studentsUsed} quota={data.school.studentQuota} />
          <Usage label={`Token AI tháng ${data.usageMonth.slice(0, 7).split("-").reverse().join("/")}`} used={data.tokensUsed} quota={data.school.monthlyTokenQuota} />
          {data.initialGrant && <p>Gói ban đầu do Manager cấp · {data.initialGrant.planCode} · {dateLabel(data.initialGrant.licenseStart)} – {dateLabel(data.initialGrant.licenseEnd)}</p>}
          <dl className={s.details}>
            <div><dt>Ngày bắt đầu</dt><dd>{dateLabel(data.school.licenseStart)}</dd></div>
            <div><dt>Ngày hết hạn</dt><dd>{dateLabel(data.school.licenseEnd)}</dd></div>
            <div><dt>Giá mỗi năm</dt><dd>{data.school.annualPriceVnd == null ? "Chưa ghi nhận" : `${data.school.annualPriceVnd.toLocaleString("vi-VN")} ₫`}</dd></div>
            <div><dt>Gói tiếp theo</dt><dd>{data.school.nextPlanCode || "Chưa có"}</dd></div>
          </dl>
          <h3 className={s.sub}>Tài khoản quản lý trường</h3>
          {data.managers.length === 0 ? <p>Chưa có tài khoản quản lý trường.</p> : <ul className={s.accounts}>{data.managers.map(manager => <li key={manager.id}><div><strong>{manager.fullName}</strong><span>{manager.email}</span></div><Badge color={manager.active ? "green" : "gray"}>{manager.active ? "Hoạt động" : "Tạm khóa"}</Badge></li>)}</ul>}
        </>;
  };
  return <Dialog.Root open={Boolean(schoolId)} onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Content className={modal.dialog} maxWidth="600px">
      <div className={modal.body}>
        <Dialog.Title mb="1">Gói sử dụng của trường</Dialog.Title>
        <Dialog.Description size="2" mb="4" color="gray">{data?.school.name ?? "Đang tải…"}</Dialog.Description>
        {renderLoading()}
        <Flex justify="end" mt="5"><Dialog.Close><Button variant="soft" color="gray">Đóng</Button></Dialog.Close></Flex>
      </div>
    </Dialog.Content>
  </Dialog.Root>;
}

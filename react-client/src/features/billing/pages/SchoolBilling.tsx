import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import PageArt from "../../../shared/ui/PageArt";
import { ShimmerLines, ShimmerText } from "../../../shared/ui/Shimmer";
import { useResource } from "../../../shared/hooks/operationsData";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Badge, Button, Card, Dialog, Table } from "@radix-ui/themes";
import { motion, useReducedMotion } from "motion/react";
import { type LicensePlan } from "../api/billingApi";
import { purchaseSchoolPlan, quoteSchoolPlan } from "../api/billingApi";
import type { LicenseStatus } from "../../account/api/userApi";
import type { PlanQuote, SchoolBilling as Billing } from "../../school/types";
import { apiMessage } from "../../../shared/lib/apiError";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import RefreshButton from "../../../shared/ui/RefreshButton";
import { CheckCircledIcon } from "@radix-ui/react-icons";
import s from "./SchoolBilling.module.css";
import { paymentPurposeLabel } from "../model/paymentPurpose";
import { TableLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import { dayText, dayTimeText } from "../../../shared/lib/dateText";

const money = (amount: number) => `${amount.toLocaleString("vi-VN")} ₫`;
const date = (value: string | null) =>
  value
    ? dayText(value)
    : "Chưa cấp";
const statuses: Record<string, string> = {
  PAID: "Đã thanh toán",
  FAILED: "Thất bại",
  PENDING: "Chờ thanh toán",
  EXPIRED: "Hết phiên",
  REQUIRES_REVIEW: "Cần đối soát",
};
type Payment = Billing["payments"][number];
const dateTime = (value: string | null) => (value ? dayTimeText(value) : "—");

/** Details of one past payment, shown in place so the manager stays on the billing page. */
function PaymentDetails({ payment, planName, onClose }: Readonly<{ payment: Payment | null; planName: (code: string) => string; onClose: () => void }>) {
  return <Dialog.Root open={payment !== null} onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Content maxWidth="460px" aria-describedby={undefined}>
      <Dialog.Title>Chi tiết giao dịch</Dialog.Title>
      {payment && <>
        <dl className={s.paymentDetails}>
          <dt>Mã giao dịch</dt><dd><code>{payment.id}</code></dd>
          <dt>Gói</dt><dd>{planName(payment.planCode)}</dd>
          <dt>Nội dung</dt><dd>{paymentPurposeLabel(payment)}</dd>
          <dt>Số tiền</dt><dd>{money(payment.amountVnd)}</dd>
          <dt>Trạng thái</dt><dd><Badge color={paymentColor(payment.status)}>{statuses[payment.status] || payment.status}</Badge></dd>
          <dt>Tạo lúc</dt><dd>{dateTime(payment.createdAt)}</dd>
          <dt>Thanh toán lúc</dt><dd>{dateTime(payment.paidAt)}</dd>
        </dl>
        {payment.status === "REQUIRES_REVIEW" && <p className={s.caption}>Giao dịch đang chờ quản trị viên đối soát. Gửi mã giao dịch trên khi liên hệ hỗ trợ.</p>}
      </>}
      <div className={s.dialogActions}>
        {payment?.status === "PENDING" && <Button asChild variant="soft"><Link to={`/signup/payment-result?vnp_TxnRef=${encodeURIComponent(payment.id)}`}>Kiểm tra trạng thái</Link></Button>}
        <Dialog.Close><Button type="button" variant="surface" color="gray">Đóng</Button></Dialog.Close>
      </div>
    </Dialog.Content>
  </Dialog.Root>;
}

function paymentColor(status: string) {
  if (status === "PAID") return "green";
  if (status === "PENDING") return "amber";
  return status === "REQUIRES_REVIEW" ? "purple" : "red";
}

/** The same three panels, with bars where the plan, the offers and the payments will stand. */
function BillingLoading() {
  const heading = (title: string) => <div className={s.sectionHeading}><h2>{title}</h2></div>;
  return <>
    <Card asChild size="3"><section className={`admin-panel ${s.currentPanel}`} aria-busy="true">{heading("Gói hiện tại và mức sử dụng")}
      <dl className={s.currentSummary}>{["Gói", "Thời hạn sử dụng", "Học sinh đang hoạt động", "Token AI tháng này"].map(label => <div key={label}><dt>{label}</dt><dd><ShimmerText width="8em" /></dd></div>)}</dl></section></Card>
    <Card asChild size="3"><section className={`admin-panel ${s.planPanel}`} aria-busy="true">{heading("Nâng gói hoặc gia hạn")}
      <p className={s.planGuide}>Nâng gói có hiệu lực ngay sau khi thanh toán, thu chênh lệch theo thời hạn còn lại. Gia hạn gói hiện tại thêm một năm.</p>
      <div className={s.planOptions}>{["a", "b", "c"].map(plan => <div className={s.planOption} key={plan} style={{ minHeight: 138 }}><ShimmerLines lines={3} label="Đang tải các gói…" /></div>)}</div>
      <p className={s.planGuide}><ShimmerText width="26em" /></p>
      <div className={s.checkout}><ShimmerText width="16em" /><ShimmerText width="18em" /></div></section></Card>
    <Card asChild size="3"><section className={`admin-panel ${s.historyPanel}`} aria-busy="true">{heading("Lịch sử thanh toán")}
      <TableLoadingSkeleton headers={["Thời gian", "Gói", "Nội dung", "Số tiền", "Trạng thái", "Giao dịch"]} rows={6} widths={[21.4, 14, 14.8, 16.8, 17.6, 15.4]} head={48} headSize={12} pad={12} rowHeight={48} phone={{ width: 800, rowHeight: 48 }} label="Đang tải lịch sử thanh toán…" /></section></Card>
  </>;
}

export default function SchoolBilling() {
  const reducedMotion = useReducedMotion();
  const navigate = useNavigate();
  const user = useSessionStore((state) => state.user);
  const [quote, setQuote] = useState<PlanQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [viewing, setViewing] = useState<Payment | null>(null);
  const billingResource = useResource<Billing>("/school/billing");
  const plansResource = useResource<LicensePlan[]>("/auth/plans");
  const licenseResource = useResource<LicenseStatus>("/user/me/license");
  const billing = billingResource.data ?? null;
  const plans = plansResource.data ?? [];
  const startsOn = licenseResource.data?.startsOn;
  const licenseWritable = licenseResource.data?.canPerformWriteOperations ?? null;
  const loading = billingResource.loading || plansResource.loading;
  const error = actionError || billingResource.error || plansResource.error || "";
  const [selectedDraft, setSelectedDraft] = useState("");
  const selected = selectedDraft || billing?.planChoices?.find(choice => choice.planCode === billing.planCode && choice.allowed)?.planCode || billing?.planChoices?.find(choice => choice.allowed)?.planCode || "";
  const load = () => { setActionError(""); setQuote(null); return Promise.all([billingResource.refresh(), plansResource.refresh(), licenseResource.refresh()]); };
  useEffect(() => {
    const actor = useSessionStore.getState().user;
    if (actor && licenseWritable !== null && actor.billingRequired !== !licenseWritable) {
      useSessionStore.getState().setUser({ ...actor, billingRequired: !licenseWritable });
    }
  }, [licenseWritable]);

  const getQuote = async () => {
    if (busy || !selected || billing?.planChoices?.find(choice => choice.planCode === selected)?.allowed !== true) return;
    setBusy(true);
    setActionError("");
    setQuote(null);
    try {
      setQuote(await quoteSchoolPlan(selected));
    } catch (err) {
      setActionError(apiMessage(err, "Không thể lấy báo giá."));
    } finally {
      setBusy(false);
    }
  };
  const pay = async () => {
    if (!quote || busy) return;
    setBusy(true);
    setActionError("");
    try {
      const payment = await purchaseSchoolPlan(quote.planCode, quote.amountVnd);
      sessionStorage.setItem("physlive.schoolPayment", payment.paymentId);
      if (payment.paymentUrl) globalThis.location.assign(payment.paymentUrl);
      else
        navigate(
          `/signup/payment-result?vnp_TxnRef=${encodeURIComponent(payment.paymentId)}`,
        );
    } catch (err) {
      setActionError(apiMessage(err, "Không thể tạo thanh toán."));
      setQuote(null);
      setBusy(false);
    }
  };
  const selectedChoice = billing?.planChoices?.find(choice => choice.planCode === selected);
  // plans that cannot be chosen mostly share one reason: said once below them, not on every card
  const blockedReasons = [...new Set(plans.filter(plan => billing?.planChoices?.find(choice => choice.planCode === plan.code)?.allowed !== true)
    .map(plan => billing?.planChoices?.find(choice => choice.planCode === plan.code)?.reason || "Chưa xác minh được gói khả dụng."))];
  const renderLicenseWritable = () => {
    if (licenseWritable) return "Đang hiệu lực";
    if (startsOn) return "Chưa bắt đầu";
    if (licenseWritable === false) return "Chưa hiệu lực";
    return "Chưa xác minh";
  };
  const renderHistory = (info: Billing) => (
    <Card asChild size="3"><section className={`admin-panel ${s.historyPanel}`}><div className={s.sectionHeading}><h2>Lịch sử thanh toán</h2><span className={s.caption}>{info.payments.length.toLocaleString("vi-VN")} giao dịch</span></div><div className={s.tableScroll}><Table.Root variant="ghost" size="2"><Table.Header><Table.Row><Table.ColumnHeaderCell>Thời gian</Table.ColumnHeaderCell><Table.ColumnHeaderCell>Gói</Table.ColumnHeaderCell><Table.ColumnHeaderCell>Nội dung</Table.ColumnHeaderCell><Table.ColumnHeaderCell>Số tiền</Table.ColumnHeaderCell><Table.ColumnHeaderCell>Trạng thái</Table.ColumnHeaderCell><Table.ColumnHeaderCell>Giao dịch</Table.ColumnHeaderCell></Table.Row></Table.Header><Table.Body>
      {info.payments.length === 0 ? <Table.Row><Table.Cell colSpan={6}><div className={s.emptyState}>Chưa có giao dịch thanh toán.</div></Table.Cell></Table.Row> : info.payments.map(payment => <Table.Row key={payment.id}><Table.Cell>{dayTimeText(payment.createdAt)}</Table.Cell><Table.Cell>{plans.find(plan => plan.code === payment.planCode)?.name || payment.planCode}</Table.Cell><Table.Cell>{paymentPurposeLabel(payment)}</Table.Cell><Table.Cell className={s.amount}>{money(payment.amountVnd)}</Table.Cell><Table.Cell><Badge color={paymentColor(payment.status)}>{statuses[payment.status] || payment.status}</Badge></Table.Cell><Table.Cell><Button type="button" variant="ghost" size="1" onClick={() => setViewing(payment)}>Xem giao dịch</Button></Table.Cell></Table.Row>)}
    </Table.Body></Table.Root></div></section></Card>
  );

  const renderCurrentPlan = (info: Billing) => (
    <Card asChild size="3"><section className={`admin-panel ${s.currentPanel}`} aria-label="Gói hiện tại và mức sử dụng">
      <div className={s.sectionHeading}><h2>Gói hiện tại và mức sử dụng</h2><Badge color={licenseWritable ? "green" : "orange"} className={s.status}>{licenseWritable && <CheckCircledIcon />}{renderLicenseWritable()}</Badge></div>
      <dl className={s.currentSummary}>
        <div><dt>Gói</dt><dd>{plans.find(plan => plan.code === info.planCode)?.name || info.planCode || (info.licenseEnd ? "Gói được cấp" : "Chưa mua gói")}</dd></div>
        <div><dt>Thời hạn sử dụng</dt><dd>{date(info.licenseStart)} — {date(info.licenseEnd)}</dd></div>
        <div><dt>Học sinh đang hoạt động</dt><dd>{info.studentsUsed.toLocaleString("vi-VN")} / {info.studentQuota == null ? "Không giới hạn" : info.studentQuota.toLocaleString("vi-VN")}</dd></div>
        <div><dt>Token AI tháng này</dt><dd>{info.tokensUsed.toLocaleString("vi-VN")} / {info.monthlyTokenQuota == null ? "Không giới hạn" : info.monthlyTokenQuota.toLocaleString("vi-VN")}</dd></div>
      </dl>
    </section></Card>
  );

  const failed = failedLoads(billingResource, plansResource);
  if (failed.length) return <div className={`admin-content ${s.billing}`}><LoadFailed title="Mua & gia hạn gói" parts={failed} /></div>;
  return <motion.div className={`admin-content ${s.billing}`} initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : .18 }}>
    <RefreshButton onClick={() => void load()} disabled={loading || busy} />
    <header className={s.pageHeading}><h1>Mua & gia hạn gói</h1><PageArt name="billing" /></header>
    {startsOn && <div className={s.notice} role="status">Gói của trường bắt đầu từ ngày {date(startsOn)}. Trước ngày đó chỉ xem được, chưa thêm hoặc sửa được.</div>}
    {user?.billingRequired && !startsOn && <div className="admin-error-banner" aria-live="polite" aria-atomic="true">Trường chưa có gói còn hiệu lực. Hãy chọn gói và thanh toán để thêm, sửa tài khoản, lớp học và để giáo viên tạo mô phỏng bằng AI.</div>}
    {error && <div className="admin-error-banner" role="alert">{error}<Button variant="soft" color="red" onClick={() => void load()}>Tải lại</Button></div>}
    {loading ? <BillingLoading /> : billing && <>
      {renderCurrentPlan(billing)}
      <Card asChild size="3"><section className={`admin-panel ${s.planPanel}`}>
        <div className={s.sectionHeading}><h2>{user?.billingRequired && !startsOn ? "Chọn gói để bắt đầu" : "Nâng gói hoặc gia hạn"}</h2><span className={s.caption}>Gói năm</span></div>
        <p className={s.planGuide}>Nâng gói có hiệu lực ngay sau khi thanh toán, thu chênh lệch theo thời hạn còn lại. Gia hạn gói hiện tại thêm một năm.</p>
        {licenseWritable === false && !startsOn && <p className={s.notice} aria-live="polite" aria-atomic="true">Gói đã hết hạn hoặc chưa hiệu lực. Chọn gói phù hợp với số học sinh để gia hạn.</p>}
        {licenseWritable === null && <p className={s.notice} aria-live="polite" aria-atomic="true">Chưa xác minh được trạng thái gói. Các lựa chọn sẽ được kiểm tra lại khi lấy báo giá.</p>}
        {plans.length === 0 ? <p className={s.emptyState}>Chưa có gói đăng ký khả dụng.</p> : <div className={s.planOptions} role="radiogroup" aria-label="Gói đăng ký">
          {plans.map(plan => {
            const choice = billing.planChoices?.find(entry => entry.planCode === plan.code);
            const disabled = busy || choice?.allowed !== true;
            const renderAllowed = () => {
              if (choice?.allowed) {
                if (choice.purpose === "UPGRADE") return "Nâng cấp ngay sau thanh toán";
                if (!billing.planCode) return "Kích hoạt gói trong một năm";
                if (billing.planCode !== plan.code) return "Đổi sang gói này trong một năm";
                return "Gia hạn thêm một năm";
              }
              return "";
            };
            return <label key={plan.code} /* NOSONAR: the label's text is the plan card rendered inside it */ className={`${s.planOption} ${selected === plan.code ? s.selectedPlan : ""} ${disabled ? s.disabledPlan : ""}`}>
              <input type="radio" name="school-plan" value={plan.code} checked={selected === plan.code} disabled={disabled} onChange={() => { setSelectedDraft(plan.code); setQuote(null); setActionError(""); }} />
              <div className={s.planCopy}><div className={s.planName}><strong>{plan.name}</strong>{billing.planCode === plan.code && <span>Hiện tại</span>}</div>
                <p>{plan.studentQuota.toLocaleString("vi-VN")} học sinh · {plan.monthlyTokenQuota == null ? "Không giới hạn token AI" : `${plan.monthlyTokenQuota.toLocaleString("vi-VN")} token/tháng`}</p>
                <div className={s.planPrice}>{money(plan.annualPriceVnd)} <small>/ năm</small></div>
                {renderAllowed() && <p className={s.choiceNote}>{renderAllowed()}</p>}
              </div>
            </label>;
          })}
        </div>}
        {blockedReasons.map(reason => <p key={reason} className={s.planGuide}>{reason}</p>)}
        <div className={s.checkout}>
          <div className={s.quote} aria-live="polite">{quote ? <><p>Tổng thanh toán: <strong>{money(quote.amountVnd)}</strong></p><small>{paymentPurposeLabel({ purpose: quote.purpose, planCode: quote.planCode, previousPlanCode: billing.planCode })} · {date(quote.licenseStart)} — {date(quote.licenseEnd)}</small>{quote.purpose === "UPGRADE" && <small>Giữ ngày hết hạn hiện tại. Gói mới có hiệu lực sau thanh toán.</small>}</> : <p className={s.quoteHint}>Chọn gói và lấy báo giá để xem số tiền thanh toán.</p>}</div>
          <div className={s.checkoutActions}><Button variant="outline" color="gray" disabled={!selected || busy || selectedChoice?.allowed !== true} loading={busy && !quote} onClick={() => void getQuote()}>Lấy báo giá</Button><Button disabled={!quote || busy} loading={busy && !!quote} onClick={() => void pay()}>Xác nhận và thanh toán qua VNPAY</Button></div>
        </div>
      </section></Card>
      {renderHistory(billing)}
      <PaymentDetails payment={viewing} planName={code => plans.find(plan => plan.code === code)?.name || code} onClose={() => setViewing(null)} />
    </>}
  </motion.div>;
}

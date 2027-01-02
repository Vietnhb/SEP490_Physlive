import { useRef, useState } from "react";
import { Badge, Button, Callout, Checkbox, Dialog, Flex, Select, Text, TextField } from "@radix-ui/themes";
import { useResource } from "../../../shared/hooks/operationsData";
import { matchesSearch } from "../../../shared/lib/searchText";
import { apiMessage } from "../../../shared/lib/apiError";
import { promoteSchoolClass } from "../api/schoolApi";
import type { PromotionPreview, PromotionStatus, SchoolClassDetail, SchoolClassSummary } from "../types";
import s from "./ClassPromotion.module.css";

type Props = {
  schoolId: string;
  source: SchoolClassSummary;
  close: () => void;
  done: (target: SchoolClassDetail) => void;
};

const options = {
  PROMOTED: "Lên lớp", RETAINED: "Ở lại lớp", TRANSFERRED: "Chuyển trường", UNPLACED: "Chưa xếp lớp",
};
const labels = { ...options, ADDED: "Thêm mới" };
const matches = (person: PromotionPreview["roster"][number], query: string) =>
  matchesSearch(person.fullName + " " + person.email, query);

/** A select whose empty value stands for the first, default choice. */
function Pick({ value, onChange, label, items }: Readonly<{
  value: string; onChange: (value: string) => void; label: string;
  items: { value: string; label: string; disabled?: boolean }[];
}>) {
  return <Select.Root value={value || "-"} onValueChange={next => onChange(next === "-" ? "" : next)}>
    <Select.Trigger aria-label={label} />
    <Select.Content position="popper">{items.map(item =>
      <Select.Item key={item.value} value={item.value || "-"} disabled={item.disabled}>{item.label}</Select.Item>)}</Select.Content>
  </Select.Root>;
}

export default function ClassPromotion(props: Readonly<Props>) {
  const { source, schoolId, close } = props;
  const preview = useResource<PromotionPreview>(`/schools/${schoolId}/classes/${source.id}/promotion`);
  const [busy, setBusy] = useState(false);
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) close(); }}>
    <Dialog.Content maxWidth="680px">
      <Dialog.Title mb="1">Lên lớp · {source.name}</Dialog.Title>
      <Dialog.Description size="2" color="gray" mb="4">
        Khối {source.gradeLevel} · {source.schoolYear} · {source.subject || "Chưa có môn học"}
      </Dialog.Description>
      {preview.error || !preview.data ? <>
        <Text size="2">{preview.error || "Đang kiểm tra danh sách cuối kỳ…"}</Text>
        <Flex justify="end" mt="4"><Button onClick={close}>Đóng</Button></Flex>
      </> : <Wizard {...props} initial={preview.data} busy={busy} setBusy={setBusy} />}
    </Dialog.Content>
  </Dialog.Root>;
}

function Wizard({ source, schoolId, initial, busy, setBusy, done, close }: Readonly<Props & {
  initial: PromotionPreview; busy: boolean; setBusy: (busy: boolean) => void;
}>) {
  // Keep the reviewed roster stable across background refreshes. The server rechecks it on submit.
  const [data] = useState(initial);
  const { roster, available, teachers, targets, gradeLevel, schoolYear } = data;
  const [step, setStep] = useState(0);
  const [targetId, setTargetId] = useState("");
  const target = targets.find(item => item.id === targetId);
  const [name, setName] = useState(source.name.replace(/^1[01]/, String(gradeLevel)));
  const [subject, setSubject] = useState(source.subject ?? "");
  const [teacher, setTeacher] = useState(String(teachers.find(t => t.id === data.teacherId)?.id ?? ""));
  const eligible = new Set(available.map(p => p.id));
  const [choices, setChoices] = useState<Record<number, PromotionStatus>>(() => Object.fromEntries(
    roster.map(p => [p.id, eligible.has(p.id) ? "PROMOTED" : "UNPLACED"])));
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const extra = available.filter(p => choices[p.id] === "ADDED");
  const rows = [...roster, ...extra];
  const students = rows.map(p => ({ studentId: p.id, status: choices[p.id] }));
  const count = (status: string) => students.filter(row => row.status === status).length;
  const promoted = count("PROMOTED");
  const total = promoted + extra.length;
  const duplicate = !target && targets.some(t => t.name.toLowerCase() === name.trim().toLowerCase());
  const blocked = source.active && data.pending > 0;
  const destination = target?.name ?? name.trim();
  const update = (id: number, value?: PromotionStatus) => {
    const next = { ...choices };
    if (value) next[id] = value;
    else delete next[id];
    setChoices(next);
  };
  const changeStep = (next: number) => {
    setError(""); setConfirmed(false); setAdding(false); setQuery(""); setFilter(""); setStep(next);
  };
  const submit = async () => {
    if (!confirmed || lock.current || blocked || !total) return;
    lock.current = true;
    setBusy(true); setError("");
    try {
      done(await promoteSchoolClass(schoolId, source.id, {
        gradeLevel, schoolYear, students, ...(target ? { targetId } :
          { name: destination, subject: subject.trim(), teacherId: teacher ? Number(teacher) : undefined }),
      }));
    } catch (err) {
      setError(apiMessage(err, "Không thể lên lớp. Vui lòng kiểm tra lại danh sách."));
      setConfirmed(false);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const visible = adding ? available.filter(p => !choices[p.id] && matches(p, query))
    : rows.filter(p => matches(p, query) && (!filter || choices[p.id] === filter));
  return <>
    <ol className={s.steps}>{["Thông tin lớp", "Học sinh", "Xác nhận"].map((title, i) =>
      <li key={title} aria-current={step === i ? "step" : undefined}>{i < step ? "✓" : i + 1} · {title}</li>)}</ol>
    {blocked && <Callout.Root color="red" mb="3"><Callout.Text>
      Còn {data.pending} bài nộp chưa xác nhận điểm. Giáo viên cần hoàn tất chấm bài trước khi lên lớp.
    </Callout.Text></Callout.Root>}
    {step === 0 && <div className={s.fields}>
      <div className={s.full}><span>Lớp đích · Khối {gradeLevel} · {schoolYear}</span>
        <Pick label="Lớp đích" value={targetId} onChange={setTargetId} items={[{ value: "", label: "Tạo lớp mới" },
          ...targets.map(t => ({ value: t.id, label: [t.name, t.subject, `${t.studentCount} học sinh`].filter(Boolean).join(" · ") }))]} />
      </div>
      {target ? <p className={s.full}>Giữ nguyên giáo viên, học sinh và dữ liệu của {target.name}.
        Học sinh được thêm sẽ nhận các bài đang mở còn hạn.</p> : <>
        <label><span>Tên lớp mới</span><TextField.Root value={name} maxLength={100} onChange={e => setName(e.target.value)} /></label>
        <label><span>Môn học</span><TextField.Root value={subject} maxLength={50} onChange={e => setSubject(e.target.value)} /></label>
        <div className={s.full}><span>Giáo viên phụ trách</span>
          <Pick label="Giáo viên phụ trách" value={teacher} onChange={setTeacher} items={[{ value: "", label: "Chưa phân công" },
            ...teachers.map(t => ({ value: String(t.id), label: `${t.fullName} · ${t.email}` }))]} />
        </div>
        {duplicate && <Text className={s.full} color="red">Tên lớp đã có. Chọn lớp đích ở trên hoặc đổi tên.</Text>}
      </>}
    </div>}
    {step > 0 && <Flex direction="column" gap="3">
      <Flex align="center" wrap="wrap" gap="2">
        <Text size="2" weight="medium">{source.name} → {destination} · {schoolYear}</Text>
        <Badge>{promoted}/{roster.length} lên lớp</Badge>
        {extra.length > 0 && <Badge color="blue">Thêm {extra.length}</Badge>}
      </Flex>
      {step === 1 && <>
        {roster.some(p => !eligible.has(p.id)) && <Text size="2" color="amber">
          Học sinh đã được xếp lớp năm mới hoặc tài khoản không còn hoạt động không thể thêm vào lớp đích.
        </Text>}
        <Flex gap="2" wrap="wrap">
          <TextField.Root style={{ flex: "1 1 160px" }} type="search" aria-label="Tìm học sinh" placeholder="Tìm theo tên hoặc email…" value={query} onChange={e => setQuery(e.target.value)} />
          {!adding && <Pick label="Lọc trạng thái" value={filter} onChange={setFilter} items={[{ value: "", label: "Tất cả" },
            ...Object.entries(labels).filter(([key]) => count(key) > 0).map(([key, label]) => ({ value: key, label: `${label} (${count(key)})` }))]} />}
          <Button variant="soft" onClick={() => { setAdding(!adding); setQuery(""); setFilter(""); }}>
            {adding ? "Xong" : "+ Thêm học sinh"}
          </Button>
        </Flex>
        <div className={`${s.list} ${s.people}`}>
          {!visible.length && <p>{adding ? "Không có học sinh phù hợp để thêm." : "Không có học sinh phù hợp."}</p>}
          {visible.map(p => <div className={s.row} key={p.id}>
            <div><strong>{p.fullName}</strong><small>{p.email}</small>
              {!eligible.has(p.id) && <small>Không thể xếp vào lớp đích</small>}</div>
            {adding ? <Button size="1" onClick={() => update(p.id, "ADDED")}>Thêm</Button>
              : choices[p.id] === "ADDED" ? <Button variant="soft" color="red" size="1" onClick={() => update(p.id)}>Bỏ thêm</Button>
              : <Pick label={"Xử lý " + p.fullName} value={choices[p.id]} onChange={value => update(p.id, value as PromotionStatus)}
                  items={Object.entries(options).map(([key, label]) => ({ value: key, label, disabled: key === "PROMOTED" && !eligible.has(p.id) }))} />}
          </div>)}
        </div>
        <Text size="2" color="gray">Chọn ở lại lớp hoặc chuyển trường chỉ ghi nhận kết quả. Tài khoản và lịch sử lớp cũ vẫn được giữ.</Text>
      </>}
      {step === 2 && <>
        <Text size="2">{target ? "Bổ sung vào lớp có sẵn" : "Tạo lớp mới"} · {(target ? target.subject : subject) || "Chưa có môn học"} · {target ?
          target.teacherNames?.join(", ") || "Chưa phân công" : teachers.find(t => String(t.id) === teacher)?.fullName ?? "Chưa phân công"}</Text>
        <div className={s.list}>
          {Object.entries(labels).map(([key, label]) => count(key) > 0 && <details key={key}>
            <summary>{label} ({count(key)})</summary>
            {rows.filter(p => choices[p.id] === key).map(p => <p key={p.id}>{p.fullName} · {p.email}</p>)}
          </details>)}
        </div>
        <Callout.Root color="amber"><Callout.Text>
          {source.active ? `Lớp ${source.name} sẽ kết thúc. ${data.openWork ? data.openWork + " bài tập đang mở sẽ bị đóng." : ""}` : "Lớp cũ vẫn ở trạng thái đã kết thúc."}
          {" "}Lịch sử chỉ được xem. Không thể hoàn tác lên lớp.
        </Callout.Text></Callout.Root>
        <Text as="label" size="2"><Checkbox disabled={busy} checked={confirmed} onCheckedChange={v => setConfirmed(v === true)} /> Tôi đã kiểm tra danh sách và đồng ý xếp {total} học sinh vào {destination}.</Text>
      </>}
    </Flex>}
    {error && <Callout.Root color="red" mt="3"><Callout.Text>{error}</Callout.Text></Callout.Root>}
    <Flex justify="end" gap="3" mt="5">
      <Button color="gray" variant="soft" disabled={busy} onClick={step ? () => changeStep(step - 1) : close}>{step ? "Quay lại" : "Hủy"}</Button>
      {step === 2 ? <Button disabled={!confirmed || busy || blocked} onClick={() => void submit()}>{busy ? "Đang xử lý…" : "Xác nhận lên lớp"}</Button>
        : <Button disabled={blocked || !destination || duplicate || (step === 1 && (!total || adding))} onClick={() => changeStep(step + 1)}>Tiếp theo →</Button>}
    </Flex>
  </>;
}

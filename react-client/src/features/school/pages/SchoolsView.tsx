import DateField from "../../../shared/ui/DateField";
import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import PageArt from "../../../shared/ui/PageArt";
import Figures from "../../../shared/ui/Figures";
import { ShimmerBars, ShimmerText } from "../../../shared/ui/Shimmer";
import RowActions from "../../../shared/ui/RowActions";
import RefreshButton from "../../../shared/ui/RefreshButton";
import { useResource } from "../../../shared/hooks/operationsData";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { Badge, Button as ThemeButton, Callout, Checkbox, Dialog, Select, Table, Text, TextField } from "@radix-ui/themes";
import { createSchool, updateSchool, type ManagedSchool } from "../api/schoolApi";
import { apiMessage } from "../../../shared/lib/apiError";
import { Loading, ErrorNotice, Button, FormField } from "../../../shared/ui/ManagementUI";
import modal from "../../../shared/ui/ModalScroll.module.css";
import ManagerSchoolClassesDialog from "../components/ManagerSchoolClassesDialog";
import SchoolSubscriptionDialog from "../components/SchoolSubscriptionDialog";
import { SUBSCRIPTION_STATUS } from "../model/schoolSubscription";
import type { ManagedPlan } from "../../billing/api/billingApi";
import { annualGrantEnd } from "../model/annualGrant";
import styles from "./SchoolsView.module.css";
import { matchesSearch } from "../../../shared/lib/searchText";
type SchoolForm = { code:string; name:string; address:string; active:boolean; licenseStart:string; planCode:string };
const blankSchool:SchoolForm={code:"",name:"",address:"",active:true,licenseStart:"",planCode:""};
const SCHOOL_PAGE_SIZES=[10,25,50];
const colors=["#23919a","#3973d2","#7956d8","#5165a4","#a1a6b1"];
const accountsOf=(item:ManagedSchool)=>`/manager/schools/${item.id}/users`;
export function SchoolsView() {
  const navigate=useNavigate();
  const catalogue = useResource<ManagedPlan[]>("/admin/plans");
  const plans = (catalogue.data ?? []).filter(plan => plan.active);
  const planName = (code: string) => catalogue.data?.find(p => p.code === code)?.name ?? code;
  const [form,setForm]=useState<SchoolForm>(blankSchool),[editing,setEditing]=useState<string|null>(null),[showForm,setShowForm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [pageSize,setPageSize]=useState(10),[page,setPage]=useState(1),[query,setQuery]=useState("");
  const [classSchool,setClassSchool]=useState<ManagedSchool|null>(null),[subscriptionId,setSubscriptionId]=useState<string|null>(null);
  const resource=useResource<ManagedSchool[]>("/admin/schools");
  const items=resource.data??[],known=resource.data!==undefined,loading=resource.loading&&!known,load=resource.refresh;
  const total=items.length;
  const filtered=items.filter(item=>matchesSearch(item.code+" "+item.name+" "+(item.address??""),query));
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize)),currentPage=Math.min(page,pageCount),pageStart=(currentPage-1)*pageSize;
  const visibleItems=filtered.slice(pageStart,pageStart+pageSize);
  const today=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Ho_Chi_Minh"});
  const day=(v:string)=>Date.parse(v+"T00:00:00Z");
  const existing = items.find(item => item.id === editing);
  const selected = plans.find(plan => plan.code === form.planCode);
  const end = annualGrantEnd(form.licenseStart);
  const expired = !!end && end < today;
  const displayDate = (value?: string | null) => value?.split("-").reverse().join("/") || "—";
  const active=items.filter(item=>item.active).length;
  const soon=items.filter(item=>item.active&&item.licenseEnd&&day(item.licenseEnd)>=day(today)&&day(item.licenseEnd)<=day(today)+30*86400000).length;
  const noPlan=items.filter(item=>!item.planCode&&!item.licenseEnd).length;
  const groupKey=(item:ManagedSchool)=>item.planCode||(item.licenseEnd?"__granted":"__none");
  const groupName=(code:string)=>{
    if(code==="__none")return "Chưa có gói";
    return code==="__granted"?"Do vận hành cấp":planName(code);
  };
  const groups=Array.from(new Set(items.map(groupKey))).map(code=>({code,name:groupName(code),count:items.filter(item=>groupKey(item)===code).length})).sort((a,b)=>b.count-a.count);
  const months=Array.from({length:6},(_,i)=>{const date=new Date(day(today));date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+i+1);const key=date.toISOString().slice(0,7);return {key,label:"T"+(date.getUTCMonth()+1),count:items.filter(item=>item.active&&item.licenseEnd?.startsWith(key)).length};});
  const maxExpiry=Math.max(1,...months.map(month=>month.count));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || (!editing && (!selected || !end || expired || catalogue.error))) return;
    setBusy(true);
    setError("");
    try {
      const { planCode, licenseStart, ...profile } = form;
      if (editing) await updateSchool(editing, profile);
      else await createSchool({ ...profile, planCode, licenseStart });
      setShowForm(false);
      setEditing(null);
      setForm(blankSchool);
      await load();
    } catch (e) {
      setError(apiMessage(e, "Không thể lưu trường học."));
      if (!editing) void catalogue.refresh();
    } finally {
      setBusy(false);
    }
  };
  const failed = failedLoads(resource);
  if (failed.length) return <div className={"admin-content " + styles.page}><LoadFailed title="Trường học" parts={failed} /></div>;
  return <div className={"admin-content "+styles.page}>
    <RefreshButton disabled={resource.refreshing} onClick={()=>void load()}/>
    <header className={styles.heading}><div><h1>Trường học</h1></div><div className={styles.headingActions}><Button primary onClick={()=>{setEditing(null);setForm({...blankSchool,licenseStart:today});void catalogue.refresh();setError("");setShowForm(true);}}><LearningIcon name="plus"/>Thêm trường</Button><PageArt name="schools" /></div></header>
    <Figures label="Thống kê trường học" loading={loading} items={[
      {art: "school", label:"Đang hoạt động",value:known?active:null,unit:known?"/ "+total.toLocaleString("vi-VN"):undefined},
      {art: "wait", label:"Hết hạn trong 30 ngày",value:known?soon:null,attention:soon>0},
      {art: "alert", label:"Chưa có gói",value:known?noPlan:null,attention:noPlan>0}
    ]}/>
    {resource.error&&<ErrorNotice error={resource.error} onRetry={()=>void load()}/>}
    <ManagerSchoolClassesDialog key={classSchool?.id ?? "no-school"} school={classSchool} onClose={() => setClassSchool(null)} />
    <SchoolSubscriptionDialog key={subscriptionId ?? "closed"} schoolId={subscriptionId} onClose={() => setSubscriptionId(null)} />
    <Dialog.Root open={showForm} onOpenChange={setShowForm}><Dialog.Content className={modal.dialog} maxWidth="620px" aria-describedby={undefined} onInteractOutside={event => event.preventDefault()}><div className={modal.body}><Dialog.Title>{editing ? "Cập nhật trường" : "Thêm trường"}</Dialog.Title>
      {error && <Callout.Root color="red" size="1" mb="4" role="alert"><Callout.Text>{error}</Callout.Text></Callout.Root>}
      <form className="admin-form-grid" onSubmit={submit}>
        <FormField label="Mã trường" htmlFor="managed-school-code"><TextField.Root maxLength={80} pattern={String.raw`[A-Za-z0-9_\-]+`} title="Chỉ dùng chữ không dấu, số, dấu gạch ngang hoặc gạch dưới" id="managed-school-code" size="3" required value={form.code} disabled={Boolean(editing)} onChange={event => setForm({ ...form, code: event.target.value })} /></FormField>
        <FormField label="Tên trường" htmlFor="managed-school-name"><TextField.Root maxLength={200} id="managed-school-name" size="3" required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></FormField>
        <FormField label="Địa chỉ" wide htmlFor="managed-school-address"><TextField.Root maxLength={300} id="managed-school-address" size="3" value={form.address} onChange={event => setForm({ ...form, address: event.target.value })} /></FormField>
        {editing ? <div className={styles.grant}>
          <strong>{existing ? groupName(groupKey(existing)) : "Gói hiện tại"}</strong>
          {existing?.licenseStart && <span>{displayDate(existing.licenseStart)} – {displayDate(existing.licenseEnd)}</span>}
          <small>Cập nhật thông tin trường giữ nguyên gói và thời hạn sử dụng.</small>
        </div> : <>
          <FormField label="Gói dịch vụ" htmlFor="managed-school-plan">
            <Select.Root size="3" required value={selected?.code ?? ""} onValueChange={planCode => setForm({ ...form, planCode })}>
              <Select.Trigger id="managed-school-plan" placeholder="Chọn gói dịch vụ" disabled={!plans.length || busy} style={{ width: "100%" }} />
              <Select.Content position="popper">{plans.map(plan =>
                <Select.Item key={plan.code} value={plan.code}>{plan.name}</Select.Item>)}</Select.Content>
            </Select.Root>
          </FormField>
          <FormField label="Ngày bắt đầu gói" htmlFor="managed-school-start">
            <DateField radix="3" id="managed-school-start" value={form.licenseStart} required
              onChange={licenseStart => setForm({ ...form, licenseStart })} />
          </FormField>
          {catalogue.error || (!catalogue.loading && !plans.length) ?
            <div className={styles.grant} role="alert">
              {catalogue.error || "Chưa có gói đang hoạt động. Hãy bật một gói trước khi tạo trường."}
              <ThemeButton type="button" variant="soft" onClick={() => void catalogue.refresh()}>Tải lại</ThemeButton>
            </div> : selected && <div className={styles.grant} aria-live="polite">
              <strong>{selected.name} · 12 tháng</strong>
              <span>{selected.annualPriceVnd.toLocaleString("vi-VN")} đ/năm</span>
              <span>Hạn mức học sinh</span><strong>{selected.studentQuota.toLocaleString("vi-VN")}</strong>
              <span>Token AI mỗi tháng</span><strong>{selected.monthlyTokenQuota?.toLocaleString("vi-VN") ?? "Không giới hạn"}</strong>
              <span>Sử dụng đến hết</span><strong>{displayDate(end)}</strong>
              {expired ? <small role="alert">Gói đã hết hạn. Hãy chọn ngày bắt đầu khác.</small> :
                <small>Manager cấp trực tiếp. Trường không cần thanh toán khi kích hoạt gói này.</small>}
            </div>}
        </>}
        <Text as="label" size="2" className="admin-checkbox" style={{ alignSelf: "end" }}><Checkbox checked={form.active} onCheckedChange={checked => setForm({ ...form, active: checked === true })} />Đang hoạt động</Text>
        <div className="admin-form-actions"><ThemeButton type="button" size="3" variant="soft" color="gray" onClick={() => setShowForm(false)}>Hủy</ThemeButton><ThemeButton type="submit" size="3" loading={busy} disabled={busy || (!editing && (!selected || !end || expired || !!catalogue.error || catalogue.refreshing))}>{busy ? "Đang lưu…" : "Lưu trường"}</ThemeButton></div>
      </form>
    </div></Dialog.Content></Dialog.Root>

    <div className={styles.layout}><section className={styles.list} aria-label="Danh sách trường học">
      <div className={styles.toolbar}><TextField.Root size="3" type="search" maxLength={160} aria-label="Tìm trường học" placeholder="Tìm mã hoặc tên trường…" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}><TextField.Slot><LearningIcon name="search"/></TextField.Slot></TextField.Root></div>
      {loading?<Loading text="Đang tải danh sách trường học…" headers={["Trường","Gói","Trạng thái","Thao tác"]} rows={pageSize} shape={{widths:[50.7,20.3,20.9,8.1],head:72,headSize:12,tinted:true,rowHeight:75,footer:64,phone:{footer:87,width:620,rowHeight:91,widths:[42.7,22.6,24.7,10]}}}/>:<><Table.Root className={styles.table} size="2" variant="ghost"><Table.Header><Table.Row><Table.ColumnHeaderCell>Trường</Table.ColumnHeaderCell><Table.ColumnHeaderCell>Gói</Table.ColumnHeaderCell><Table.ColumnHeaderCell>Trạng thái</Table.ColumnHeaderCell><Table.ColumnHeaderCell>Thao tác</Table.ColumnHeaderCell></Table.Row></Table.Header><Table.Body>{visibleItems.map(item=><Table.Row key={item.id}><Table.Cell><Link className={styles.schoolName} to={accountsOf(item)}>{item.name}</Link><small className={styles.secondary}>{item.code} · {item.address||"Chưa cập nhật địa chỉ"}</small></Table.Cell><Table.Cell><Badge variant="soft" color={item.planCode?"indigo":"gray"}>{groupName(groupKey(item))}</Badge><small className={styles.secondary}>{item.licenseEnd?"Hết hạn "+item.licenseEnd.split("-").reverse().join("/"):"Chưa thiết lập thời hạn"}</small></Table.Cell><Table.Cell><Badge color={SUBSCRIPTION_STATUS[item.subscriptionStatus??"UNKNOWN"].color}>{SUBSCRIPTION_STATUS[item.subscriptionStatus??"UNKNOWN"].label}</Badge><small className={styles.secondary}>{item.active?"Trường đang hoạt động":"Trường đã tắt"}</small></Table.Cell><Table.Cell><RowActions subject={item.name} actions={[
        {label:"Xem tài khoản",onSelect:()=>navigate(accountsOf(item))},
        {label:"Xem lớp học",onSelect:()=>setClassSchool(item)},
        {label:"Xem gói",onSelect:()=>setSubscriptionId(item.id)},
        {label:"Sửa thông tin",onSelect:()=>{setEditing(item.id);setForm({code:item.code,name:item.name,address:item.address??"",active:item.active,licenseStart:"",planCode:""});setError("");setShowForm(true);}}
      ]}/></Table.Cell></Table.Row>)}</Table.Body></Table.Root>{visibleItems.length===0&&<p className={styles.empty}>{query?"Không tìm thấy trường phù hợp.":"Chưa có trường học."}</p>}
      <div className={styles.pagination}><span aria-live="polite">{filtered.length===0?"0 trường học":`Hiển thị ${pageStart+1}–${Math.min(pageStart+pageSize,filtered.length)} / ${filtered.length} trường học`}</span><div><Select.Root size="2" value={String(pageSize)} onValueChange={value=>{setPageSize(Number(value));setPage(1);}}><Select.Trigger aria-label="Số trường học trên mỗi trang"/><Select.Content>{SCHOOL_PAGE_SIZES.map(size=><Select.Item key={size} value={String(size)}>{size} / trang</Select.Item>)}</Select.Content></Select.Root><ThemeButton size="2" variant="surface" disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>Trước</ThemeButton><span>Trang {currentPage}/{pageCount}</span><ThemeButton size="2" variant="surface" disabled={currentPage>=pageCount} onClick={()=>setPage(currentPage+1)}>Sau</ThemeButton></div></div></>}
    </section><aside className={styles.insights}>
      <section className={styles.panel}><h2>Trường theo gói</h2><p>Mỗi vạch là một trường</p><div className={styles.bigNumber}><LearningIcon name="book"/><strong>{loading?<ShimmerText width="2em" />:known?total:"—"}</strong></div>{loading&&<ShimmerBars rows={6} label="Đang tải số trường theo gói…" />}<div className={styles.barcode} role="img" aria-label={groups.map(group=>group.name+": "+group.count+" trường").join("; ")||"Chưa có dữ liệu"}>{groups.map((group,i)=>Array.from({length:group.count},(_,n)=><i key={group.code+n} style={{background:colors[i%colors.length]}}/>))}</div><ul className={styles.groups}>{groups.map((group,i)=><li key={group.code}><i style={{background:colors[i%colors.length]}}/><div><strong>{group.name}</strong><small>{group.count} trường</small></div><span>{Math.round(group.count/Math.max(1,total)*100)}%</span></li>)}</ul>{known&&total===0&&<p>Chưa có dữ liệu trường học.</p>}</section>
      <section className={styles.panel}><div className={styles.panelHeading}><h2>Gói sắp hết hạn</h2><span>6 tháng tới</span></div><div className={styles.expiryChart} role="img" aria-label={months.map(month=>month.key+": "+month.count+" trường").join("; ")}>{months.map(month=><div key={month.key} title={month.key+": "+month.count+" trường"}><b>{loading?<ShimmerText width="1em" />:known?month.count:"—"}</b><span><i style={{height:Math.max(2,month.count/maxExpiry*96)+"px"}}/></span><small>{month.label}</small></div>)}</div><p>Ngày hết hạn của các trường đang hoạt động, từ tháng kế tiếp.</p></section>
    </aside></div>
  </div>;
}
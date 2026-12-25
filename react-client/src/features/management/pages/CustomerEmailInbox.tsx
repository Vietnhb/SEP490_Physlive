import DateField from "../../../shared/ui/DateField";
import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import { ShimmerRows, ShimmerText } from "../../../shared/ui/Shimmer";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Select } from "@radix-ui/themes";
import { EnvelopeClosedIcon, MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { useResource } from "../../../shared/hooks/operationsData";
import RefreshButton from "../../../shared/ui/RefreshButton";
import PageArt from "../../../shared/ui/PageArt";
import { Delivery, EmailDetail } from "../components/CustomerEmailPanel";
import type { InboxItem } from "../model/customerEmail";
import s from "./CustomerEmailInbox.module.css";
type InboxPage={items:InboxItem[];totalElements:number;page:number;size:number;totalPages:number};
const format=(date:string)=>new Date(date).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",dateStyle:"short",timeStyle:"short"});
function Choice({label,value,options,onChange}:Readonly<{label:string;value:string;options:[string,string][];onChange:(value:string)=>void}>){
 return <label className={s.field}><span>{label}</span><Select.Root value={value||"ALL"} onValueChange={value=>onChange(value==="ALL"?"":value)}><Select.Trigger aria-label={label}/><Select.Content position="popper">{options.map(([key,text])=><Select.Item key={key} value={key}>{text}</Select.Item>)}</Select.Content></Select.Root></label>;
}
export default function CustomerEmailInbox(){
 const [params,setParams]=useSearchParams();
 const school=params.get("school")||"", selected=params.get("thread"), selectedSchool=params.get("threadSchool")||school;
 const [query,setQuery]=useState(""),[delivery,setDelivery]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState("");
 const [page,setPage]=useState(0),[size,setSize]=useState(10);
 const search=new URLSearchParams({query,delivery,from,to,page:String(page),size:String(size)});
 if(!from){ search.delete("from"); }if(!to){ search.delete("to"); }if(school){ search.set("schoolId",school); }
 const resource=useResource<InboxPage>("/reports/customer-usage/email-inbox?"+search);
 const data=resource.data;
 const automation=useResource<{enabled:boolean;configured:boolean}>("/reports/customer-usage/email-inbox/automation");
 const change=(action:()=>void)=>{action();setPage(0);};
 const open=(item:InboxItem)=>{const next=new URLSearchParams(params);next.set("thread",item.id);next.set("threadSchool",item.schoolId);setParams(next);};
 const reset=()=>{setQuery("");setDelivery("");setFrom("");setTo("");setPage(0);setParams(selected&&selectedSchool?{thread:selected,threadSchool:selectedSchool}:{});};
 // the newest email of the list is open until another is picked
 const first=data?.items[0], shown=selected&&selectedSchool?{id:selected,schoolId:selectedSchool}:first;
 const renderReader=()=>{
  if(shown) return <EmailDetail key={shown.id} schoolId={shown.schoolId} emailId={shown.id}/>;
  return resource.loading?<div style={{padding:20}}><ShimmerRows rows={2} rowHeight={82}/></div>:<div className={s.welcome}><EnvelopeClosedIcon/><h2>Chưa có email để xem</h2></div>;
 };
 const renderData = () => {
   if (data||resource.error) {
     if (data&&!data.items.length) return <div className={s.empty}><EnvelopeClosedIcon/><strong>Không có email phù hợp</strong><p>Thay đổi bộ lọc để tra cứu. Email được tạo khi trường đạt mốc cần nhắc.</p></div>;
     return <div className={s.mailList}>{data?.items.map(item=><button key={item.id} className={[s.mail,shown?.id===item.id?s.selected:""].join(" ")} onClick={()=>open(item)} aria-pressed={shown?.id===item.id}>
     <div className={s.top}><strong title={item.schoolName}>{item.schoolName}</strong><time>{format(item.createdAt)}</time></div>
     <div className={s.subject}><span title={item.subject}>{item.subject}</span></div>
     <div className={s.bottom}><Delivery status={item.status}/></div>
    </button>)}</div>;
   }
   return <div style={{padding:16}}><ShimmerRows rows={5} rowHeight={82} label="Đang tải hộp thư…"/></div>;
 };
 const failed = failedLoads(resource);
 if (failed.length) return <main className={s.page}><LoadFailed title="Nhật ký email tự động" parts={failed} /></main>;
 return <main className={s.page}>
  <RefreshButton disabled={resource.refreshing} onClick={()=>void resource.refresh()}/>
  <header className={s.heading}><h1>Nhật ký email tự động</h1><PageArt name="support" /></header>
  {automation.data&&(!automation.data.enabled||!automation.data.configured)&&<p className={s.error} aria-live="polite" aria-atomic="true">Gửi email tự động chưa hoạt động.</p>}
  <section className={s.filters} aria-label="Bộ lọc email">
   <label className={s.field}><span>Tìm kiếm</span><div className={s.search}><MagnifyingGlassIcon/><input value={query} placeholder="Trường, tiêu đề hoặc email…" onChange={e=>change(()=>setQuery(e.target.value))}/></div></label>
   <Choice label="Trạng thái gửi" value={delivery} onChange={value=>change(()=>setDelivery(value))} options={[["ALL","Tất cả trạng thái"],["QUEUED","Chờ gửi"],["SENDING","Đang gửi"],["ACCEPTED","Đã gửi"],["DELIVERED","Đã chuyển đến"],["UNKNOWN","Chưa xác định kết quả"],["DELAYED","Chuyển thư chậm"],["FAILED","Gửi thất bại"],["SKIPPED","Đã bỏ qua"],["BOUNCED","Bị trả lại"],["COMPLAINED","Bị báo spam"]]}/>
   <label className={s.field}><span>Gửi từ ngày</span><DateField aria-label="Gửi từ ngày" value={from} onChange={value =>change(()=>setFrom(value))}/></label>
   <label className={s.field}><span>Đến ngày</span><DateField aria-label="Đến ngày" min={from} value={to} onChange={value =>change(()=>setTo(value))}/></label>
   <Button variant="ghost" onClick={reset}>Xóa bộ lọc</Button>
  </section>
  {school&&<div className={s.scope}>Đang lọc theo trường đã chọn. <Button size="1" variant="ghost" onClick={()=>{const next=new URLSearchParams(params);next.delete("school");setParams(next);setPage(0);}}>Xem tất cả trường</Button></div>}
  {resource.error&&<p role="alert" className={s.error}>{resource.error}</p>}
  <div className={s.workspace}>
   <section className={s.inbox} aria-label="Danh sách email"><div className={s.listHeading}><strong>{data?data.totalElements+" email":resource.loading?<ShimmerText width="5em" label="Đang tải email…" />:"Email đã gửi"}</strong>{resource.refreshing&&data&&<small>Đang cập nhật…</small>}</div>
    {renderData()}
    {data&&<footer className={s.pagination}><Choice label="Số dòng" value={String(size)} options={[["5","5"],["10","10"],["20","20"],["50","50"]]} onChange={value=>change(()=>setSize(Number(value)))}/>{data.totalPages>1&&<><span>{data.page+1}/{data.totalPages}</span><Button size="1" variant="soft" disabled={data.page===0||resource.refreshing} onClick={()=>setPage(data.page-1)}>Trước</Button><Button size="1" variant="soft" disabled={data.page+1>=data.totalPages||resource.refreshing} onClick={()=>setPage(data.page+1)}>Sau</Button></>}</footer>}
   </section>
   <section className={s.reader} aria-label="Chi tiết email">{renderReader()}</section>
  </div>
 </main>;
}

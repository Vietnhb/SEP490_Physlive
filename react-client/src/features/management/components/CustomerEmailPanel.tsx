import { ShimmerLines } from "../../../shared/ui/Shimmer";
import { useState } from "react";
import { Badge, Button } from "@radix-ui/themes";
import { Link } from "react-router-dom";
import { useResource } from "../../../shared/hooks/operationsData";
import s from "./CustomerEmailPanel.module.css";
type Mail={id:string;actorName:string;recipient:string;subject:string;body:string;reason:string;status:string;lastError:string|null;createdAt:string;sentAt:string|null;canRetry:boolean};
type MailPage={items:Mail[];totalElements:number;page:number;size:number;totalPages:number;configured:boolean};
const statuses:Record<string,string>={QUEUED:"Chờ gửi",SENDING:"Đang gửi",UNKNOWN:"Chưa xác định kết quả",ACCEPTED:"Đã gửi",DELAYED:"Chuyển thư chậm",DELIVERED:"Đã chuyển đến",BOUNCED:"Bị trả lại",COMPLAINED:"Bị báo spam",SKIPPED:"Đã bỏ qua",FAILED:"Gửi thất bại"};
const date=(value:string)=>new Date(value).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"});
export function Delivery({status}:Readonly<{status:string}>){
 const pickColor = () => {
   if (status==="DELIVERED") return "green";
   if (["BOUNCED","FAILED","COMPLAINED"].includes(status)) return "red";
   if (["UNKNOWN","DELAYED"].includes(status)) return "amber";
   return "blue";
 };
 return <Badge color={pickColor()}>{statuses[status]||status}</Badge>;
}
/** One email of the log: what was sent, to whom, and how far its delivery got. */
export function EmailDetail({schoolId,emailId,onClose}:Readonly<{schoolId:string;emailId:string;onClose?:()=>void}>){
 const resource=useResource<Mail>("/reports/customer-usage/"+schoolId+"/emails/"+emailId);const mail=resource.data;
 const renderBody = () => {
   if (resource.error) return <p role="alert">{resource.error}</p>;
   if (mail) return <article className={s.message}><div className={s.messageTop}><strong>{mail.subject}</strong><Delivery status={mail.status}/></div><p className={s.meta}>Đến: {mail.recipient} · {date(mail.createdAt)} · {mail.actorName}</p>{mail.lastError&&<p className={s.failure}>{mail.lastError}</p>}<p className={s.body}>{mail.body}</p></article>;
   return <ShimmerLines lines={6} label="Đang tải email…" />;
 };
 return <section className={s.thread} aria-label="Chi tiết email">{onClose&&<header><h3>Chi tiết email</h3><Button size="1" variant="ghost" onClick={onClose}>Đóng chi tiết</Button></header>}{renderBody()}</section>;
}
export default function CustomerEmailPanel({schoolId}:Readonly<{schoolId:string}>){
 const [page,setPage]=useState(0),[selected,setSelected]=useState<string|null>(null);
 const resource=useResource<MailPage>("/reports/customer-usage/"+schoolId+"/emails?page="+page+"&size=10");const data=resource.data;
 return <section className={s.panel} aria-label="Nhật ký email của trường">
  <header><div><h3>Nhật ký email</h3><Link to={"/manager/emails?school="+schoolId}>Xem tất cả nhật ký của trường</Link><p className={s.muted}>Hệ thống tự gửi nhắc hạn gói và hạn mức AI. Manager chỉ theo dõi kết quả gửi.</p></div></header>
  {resource.error&&<p role="alert" className={s.error}>{resource.error}</p>}
  {selected&&<EmailDetail schoolId={schoolId} emailId={selected} onClose={()=>setSelected(null)}/>}
  {data||resource.error?data&&<><div className={s.historyHeading}><h4>Lịch sử email ({data.totalElements})</h4><Button size="1" variant="ghost" disabled={resource.refreshing} onClick={()=>void resource.refresh()}>Làm mới nhật ký</Button></div>
   {data.items.length?<ul className={s.list}>{data.items.map(mail=><li key={mail.id}><div className={s.messageTop}><button className={s.title} onClick={()=>setSelected(mail.id)} title={mail.subject}>{mail.subject}</button><Delivery status={mail.status}/></div><p className={s.meta}>{date(mail.createdAt)} · {mail.actorName}</p>{mail.lastError&&<p className={s.failure}>{mail.lastError}</p>}<div className={s.actions}><Button size="1" variant="ghost" onClick={()=>setSelected(mail.id)}>Xem chi tiết</Button></div></li>)}</ul>:<p className={s.muted}>Chưa có email được ghi nhận cho trường này.</p>}
   {data.totalPages>1&&<div className={s.pager}><Button size="1" disabled={page===0||resource.refreshing} onClick={()=>setPage(page-1)}>Trước</Button><span>Trang {page+1}/{data.totalPages}</span><Button size="1" disabled={page+1>=data.totalPages||resource.refreshing} onClick={()=>setPage(page+1)}>Sau</Button></div>}</>:<p aria-live="polite" aria-atomic="true">Đang tải nhật ký…</p>}
  <p className={s.muted}>“Đã gửi”: dịch vụ đã tiếp nhận. “Đã chuyển đến”: máy chủ người nhận đã nhận thư, chưa xác nhận người nhận đã đọc. Email thủ công trước đây vẫn được lưu để tra cứu.</p>
 </section>;
}

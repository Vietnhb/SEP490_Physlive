import { useEffect, useRef, useState } from "react";
import { useResource } from "../../../shared/hooks/operationsData";
import type { NotificationFeed, NotificationItem } from "../../../shared/notifications/NotificationBell";

/** School replies to customer emails, read from the bell's own feed (same query, so no extra polling). */
export function useCustomerEmailAlerts(){
 const resource=useResource<NotificationFeed>("/notifications");
 const replies=(resource.data?.items??[]).filter(item=>item.kind==="EMAIL_REPLY");
 const unreadCount=replies.filter(item=>item.unread).length;
 const seen=useRef<Set<string>|null>(null);
 const [notice,setNotice]=useState<NotificationItem|null>(null);
 useEffect(()=>{
  const items=resource.data?.items.filter(item=>item.kind==="EMAIL_REPLY");if(!items)return;
  if(seen.current){const fresh=items.find(item=>item.unread&&!seen.current!.has(item.key));if(fresh)setNotice(fresh);}
  else seen.current=new Set();
  items.forEach(item=>seen.current!.add(item.key));
 },[resource.data]);
 useEffect(()=>{if(!notice){ return; }const timer=globalThis.setTimeout(()=>setNotice(null),12000);return ()=>globalThis.clearTimeout(timer);},[notice]);
 return {unreadCount,refresh:resource.refresh,notice,dismiss:()=>setNotice(null)};
}

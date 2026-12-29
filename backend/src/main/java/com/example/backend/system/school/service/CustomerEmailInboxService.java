package com.example.backend.system.school.service;

import com.example.backend.common.text.SearchText;
import com.example.backend.exception.ApiException;
import java.time.*;
import java.sql.Timestamp;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service @RequiredArgsConstructor
public class CustomerEmailInboxService {
 private final CustomerContactService contacts;
 private final NamedParameterJdbcTemplate jdbc;
 public record Item(UUID id,UUID schoolId,String schoolName,String recipient,String subject,String preview,
   String status,String actorName,Instant createdAt) {}
 public record Page(List<Item> items,long totalElements,int page,int size,int totalPages) {}
 static final String FROM=" FROM school_customer_emails e JOIN schools s ON s.id=e.school_id";
 static final String SELECT="SELECT e.id,e.school_id,s.name AS school_name,e.recipient,e.subject,left(e.body,200) AS preview,e.status,e.actor_name,e.created_at";
 static Instant time(java.sql.ResultSet r,String name)throws java.sql.SQLException{
  return r.getTimestamp(name).toInstant();
 }
 /** What the email log is narrowed to; empty text, ALL or no date leaves that filter out. */
 public record MailFilter(String query,String delivery,UUID schoolId,LocalDate from,LocalDate to){}
 @Transactional(readOnly=true) public Page list(MailFilter mail,int page,int size){
  String query=mail.query();
  String delivery=mail.delivery();
  UUID schoolId=mail.schoolId();
  LocalDate from=mail.from();
  LocalDate to=mail.to();
  contacts.manager();
  if(!delivery.isEmpty()&&!Set.of("QUEUED","SENDING","UNKNOWN","ACCEPTED","DELAYED","DELIVERED","BOUNCED","COMPLAINED","FAILED","SKIPPED").contains(delivery))throw ApiException.badRequest("Trạng thái gửi không hợp lệ.");
  if(from!=null&&to!=null&&from.isAfter(to))throw ApiException.badRequest("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
  var p=new HashMap<String,Object>();
  String where=" WHERE true";
  if(query!=null&&!query.isBlank()){
   where+=" AND (strpos(vn_fold(s.name),:query)>0 OR strpos(vn_fold(e.subject),:query)>0 OR strpos(lower(e.recipient),:query)>0)";
   p.put("query",SearchText.fold(query.trim()));
  }
  if(!delivery.isEmpty()){
   where+=" AND e.status=:delivery";
   p.put("delivery",delivery);
  }
  if(schoolId!=null){
   where+=" AND e.school_id=:school";
   p.put("school",schoolId);
  }
  var zone=ZoneId.of("Asia/Ho_Chi_Minh");
  if(from!=null){
   where+=" AND e.created_at>=:from";
   p.put("from",Timestamp.from(from.atStartOfDay(zone).toInstant()));
  }
  if(to!=null){
   where+=" AND e.created_at<:to";
   p.put("to",Timestamp.from(to.plusDays(1).atStartOfDay(zone).toInstant()));
  }
  long total=Objects.requireNonNullElse(jdbc.queryForObject("SELECT count(*) "+FROM+where,p,Long.class),0L);
  size=Math.clamp(size,1,50);
  int pages=Math.max(1,(int)((total+size-1)/size));
  page=Math.clamp(page,0,pages-1);
  p.put("limit",size);
  p.put("offset",page*size);
  return new Page(items(where,p),total,page,size,pages);
 }
 private List<Item> items(String where,Map<String,Object> p){
  return jdbc.query(SELECT+FROM+where+" ORDER BY e.created_at DESC,e.id DESC LIMIT :limit OFFSET :offset",p,(r,i)->new Item(
   r.getObject("id",UUID.class),r.getObject("school_id",UUID.class),r.getString("school_name"),r.getString("recipient"),r.getString("subject"),r.getString("preview"),r.getString("status"),r.getString("actor_name"),time(r,"created_at")));
 }
}

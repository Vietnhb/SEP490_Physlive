package com.example.backend.system.school.service;
import com.example.backend.config.CustomerEmailProperties;
import com.example.backend.exception.ApiException;
import com.example.backend.system.school.dto.CustomerEmailContracts.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
@Service @RequiredArgsConstructor
public class CustomerEmailService {
 private final CustomerContactService contacts;
 private final NamedParameterJdbcTemplate jdbc;
 private final CustomerEmailProperties config;
 static Instant instant(ResultSet r,String column)throws SQLException{
  return r.getTimestamp(column)==null?null:r.getTimestamp(column).toInstant();
 }
 static final RowMapper<Mail> MAIL=(r,i)->new Mail(r.getObject("id",UUID.class),r.getString("actor_name"),r.getString("recipient"),r.getString("subject"),r.getString("body"),r.getString("reason"),r.getString("status"),r.getString("last_error"),r.getInt("attempts"),instant(r,"created_at"),instant(r,"sent_at"),instant(r,"status_at"),false);
 static final String SELECT="SELECT e.* FROM school_customer_emails e ";
 static boolean validAddress(String address){
  return address!=null&&address.length()<=255&&wellFormed(address)&&!address.contains("\r")&&!address.contains("\n")&&!address.toLowerCase(Locale.ROOT).endsWith(".invalid");
 }
 /** One "@" with something before it, and a dot inside the part after it; no spaces or angle brackets anywhere. */
 private static boolean wellFormed(String address){
  int at=address.indexOf('@');
  if(at<=0||at!=address.lastIndexOf('@'))return false;
  for(int i=0;i<address.length();i++){
   char c=address.charAt(i);
   if(c=='<'||c=='>'||c==' '||c=='\t'||c=='\n'||c==0x0B||c=='\f'||c=='\r')return false;
  }
  int dot=address.indexOf('.',at+2);
  return dot>0&&dot<address.length()-1;
 }
 @Transactional(readOnly=true) public Page list(UUID schoolId,int page,int size){
  contacts.manager();
  contacts.schoolInfo(schoolId);
  var p=new HashMap<String,Object>();
  p.put("school",schoolId);
  long total=Objects.requireNonNullElse(jdbc.queryForObject("SELECT count(*) FROM school_customer_emails WHERE school_id=:school",p,Long.class),0L);
  size=Math.clamp(size,1,50);
  int pages=Math.max(1,(int)((total+size-1)/size));
  page=Math.clamp(page,0,pages-1);
  p.put("limit",size);
  p.put("offset",page*size);
  return new Page(jdbc.query(SELECT+"WHERE e.school_id=:school ORDER BY e.created_at DESC,e.id DESC LIMIT :limit OFFSET :offset",p,MAIL),total,page,size,pages,config.configured());
 }
 Mail find(UUID schoolId,UUID emailId){
  return jdbc.query(SELECT+"WHERE e.school_id=:school AND e.id=:id",Map.of("school",schoolId,"id",emailId),MAIL).stream().findFirst().orElseThrow(()->ApiException.notFound("Không tìm thấy email của trường."));
 }
 /** One email of the log, as it was sent and how far its delivery got. */
 @Transactional(readOnly=true) public Mail detail(UUID schoolId,UUID emailId){
  contacts.manager();
  return find(schoolId,emailId);
 }
 @Transactional public Mail compose(UUID schoolId,Compose input){
  contacts.manager();
  throw ApiException.forbidden("Email nhắc được gửi tự động. Manager chỉ được xem nhật ký.");
 }
 @Transactional public Mail retry(UUID schoolId,UUID id){
  contacts.manager();
  throw ApiException.forbidden("Hệ thống tự thử lại email. Manager chỉ được xem nhật ký.");
 }
}

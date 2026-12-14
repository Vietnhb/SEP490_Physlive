package com.example.backend.system.school.service;
import com.example.backend.exception.ApiException;
import com.example.backend.system.realtime.controller.RealtimeChangePublisher;
import com.fasterxml.jackson.databind.*;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
@Service
public class CustomerEmailWebhook {
 private final NamedParameterJdbcTemplate jdbc;
 private final ObjectMapper json;
 private final RealtimeChangePublisher changes;
 private final TransactionTemplate tx;
 public CustomerEmailWebhook(NamedParameterJdbcTemplate jdbc,ObjectMapper json,RealtimeChangePublisher changes,PlatformTransactionManager manager){
  this.jdbc=jdbc;
  this.json=json;
  this.changes=changes;
  tx=new TransactionTemplate(manager);
 }
 static final Map<String,Integer> RANK=Map.of("email.sent",10,"email.delivery_delayed",20,"email.delivered",30,"email.failed",40,"email.bounced",50,"email.complained",60);
 static final Map<String,String> STATUS=Map.of("email.sent","ACCEPTED","email.delivery_delayed","DELAYED","email.delivered","DELIVERED","email.failed","FAILED","email.bounced","BOUNCED","email.complained","COMPLAINED");
 public void handle(String eventId,byte[] raw){
  if(Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM school_customer_email_events WHERE event_id=:id)",Map.of("id",eventId),Boolean.class)))return;
  JsonNode event;
  UUID provider;
  Instant occurred;
  String type;
  try{
   event=json.readTree(raw);
   type=event.path("type").asText();
   if(type.length()>64)throw new IllegalArgumentException();
   provider=UUID.fromString(event.path("data").path("email_id").asText());
   occurred=Instant.parse(event.path("created_at").asText());
   }catch(Exception e){
    throw ApiException.badRequest("Nội dung webhook không hợp lệ.");
   }
  tx.execute(status->{
   var p=new HashMap<String,Object>();
   p.put("event",eventId);
   p.put("provider",provider);
   p.put("type",type);
   p.put("at",Timestamp.from(occurred));
   p.put("rank",RANK.getOrDefault(type,0));
   p.put("status",STATUS.get(type));
   if(jdbc.update("INSERT INTO school_customer_email_events(event_id,provider_id,event_type,occurred_at,delivery_rank,delivery_status) VALUES(:event,:provider,:type,:at,:rank,:status) ON CONFLICT(event_id) DO NOTHING",p)==0)return null;
   CustomerEmailWorker.project(jdbc,provider);
   changes.changed("/api/reports/customer-usage");
   return null;
  });
 }
}

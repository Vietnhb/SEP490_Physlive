package com.example.backend.system.school.service;
import com.example.backend.config.CustomerEmailProperties;
import com.example.backend.config.SchoolEmailReminderProperties;
import com.fasterxml.jackson.databind.*;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
@Slf4j @Component
public class CustomerEmailGateway {
 private static final URI RESEND=URI.create("https://api.resend.com/emails");
 private final URI resend;
 private final String site;
 private final CustomerEmailProperties config;
 private final ObjectMapper json;
 private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
 @Autowired public CustomerEmailGateway(CustomerEmailProperties config,SchoolEmailReminderProperties reminders,ObjectMapper json){
  this(config,json,reminders.applicationUrl(),RESEND);
 }
 CustomerEmailGateway(CustomerEmailProperties config,ObjectMapper json,String site,URI resend){
  this.site=site;
  this.resend=resend;
  this.config=config;
  this.json=json;
 }
 public static class GatewayException extends RuntimeException {
  public final boolean retryable;
  public GatewayException(boolean retryable){
   super("Dịch vụ email chưa xử lý được yêu cầu.");
   this.retryable=retryable;
  }
 }
 /** Worth trying again later: the service is down, overloaded, slow, or paused by its platform (402 = project over quota); 409 = Resend is still busy with the same email. */
 static boolean retryable(int status){
  return status>=500||status==429||status==408||status==409||status==402;
 }
 public JsonNode invoke(Map<String,Object> body){
  URI uri;
  try{
   uri=URI.create(config.edgeUrl());
   if(!"https".equals(uri.getScheme())&&!Set.of("127.0.0.1","localhost").contains(uri.getHost()))throw new GatewayException(false);
  }catch(IllegalArgumentException e){
   throw new GatewayException(true);
  }
  return post(uri,Map.of("X-PhysLive-Mail-Secret",config.bridgeSecret()),body);
 }
 private JsonNode post(URI uri,Map<String,String> headers,Map<String,Object> body){
  try{
   var builder=HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(20)).header("Content-Type","application/json");
   headers.forEach(builder::header);
   var request=builder.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build();
   var response=http.send(request,HttpResponse.BodyHandlers.ofInputStream());
   byte[] bytes;
   try(var stream=response.body()){
    bytes=stream.readNBytes(400001);
   }if(bytes.length>400000)throw new GatewayException(true);
   if(response.statusCode()<200||response.statusCode()>=300){
    log.warn("Email service {} answered {}: {}",uri.getHost(),response.statusCode(),reason(bytes));
    throw new GatewayException(retryable(response.statusCode()));
   }
   var result=json.readTree(bytes);
   if(result==null||!result.isObject())throw new GatewayException(true);
   return result;
  }catch(GatewayException e){
   throw e;
  }catch(InterruptedException e){
   Thread.currentThread().interrupt();
   throw new GatewayException(true);
  }catch(Exception e){
   throw new GatewayException(true);
  }
 }
 /** The name of the error only: the message may repeat the address of the person written to. */
 private String reason(byte[] bytes){
  try{
   String name=json.readTree(bytes).path("name").asText();
   return name.matches("[a-z_]{1,60}")?name:"-";
  }catch(Exception e){
   return "-";
  }
 }
 public UUID send(UUID id,String recipient,String subject,String body,UUID token){
  // the same key for every attempt at one email, so a repeat after a lost answer is not a second email
  var response=config.direct()?post(resend,Map.of("Authorization","Bearer "+config.resendKey(),"Idempotency-Key","physlive-customer/"+id),Map.of("from",config.from(),"to",List.of(recipient),"subject",subject,"text",body,"html",CustomerEmailLayout.html(subject,body,site))):invoke(Map.of("action","send","id",id,"to",recipient,"subject",subject,"text",body,"replyToken",token));
  try{
   return UUID.fromString(response.path("id").asText());
  }catch(Exception e){
   throw new GatewayException(true);
  }
 }
}

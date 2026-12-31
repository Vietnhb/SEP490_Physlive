package com.example.backend.system.school.service;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.regex.*;
import org.springframework.web.util.HtmlUtils;
/**
 * The designed version of an email whose plain text is what the log keeps. A line "Label: https://..." becomes a link,
 * the first of them a button; the last paragraph goes below the card. Everything written by people is escaped.
 */
final class CustomerEmailLayout {
 private static final String PAGE=load();
 private static final Pattern LINK=Pattern.compile("^([^:\\n]{1,80}): (https?://\\S+)$");
 private static final Pattern SLOT=Pattern.compile("\\{\\{(\\w+)}}");
 private static final String PREFIX="[PhysLive] ";
 private CustomerEmailLayout(){}
 static String html(String subject,String body,String site){
  String title=subject.startsWith(PREFIX)?subject.substring(PREFIX.length()):subject;
  int school=title.indexOf(" – ");
  if(school>0)title=title.substring(0,school);
  String[] paragraphs=body.strip().split("\\n\\s*\\n");
  int last=paragraphs.length>1?paragraphs.length-1:paragraphs.length;
  var content=new StringBuilder();
  boolean button=false;
  for(int i=0;i<last;i++){
   var text=new StringBuilder();
   for(String line:paragraphs[i].split("\\n")){
    Matcher link=LINK.matcher(line.strip());
    if(!link.matches()){
     text.append(text.isEmpty()?"":"<br>").append(safe(line.strip()));
     continue;
    }
    String label=safe(link.group(1));
    String url=safe(link.group(2));
    if(button)content.append("<p style=\"margin:0 0 6px;font-size:14px;line-height:1.6;color:#566570;\">").append(label).append(": <a href=\"").append(url).append("\" style=\"color:#0f7c84;\">").append(url).append("</a></p>\n");
    else content.append("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:22px 0;\"><tr><td style=\"background:#0f7c84;border-radius:8px;\"><a href=\"").append(url).append("\" style=\"display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;\">").append(label).append("</a></td></tr></table>\n");
    button=true;
   }
   if(!text.isEmpty())content.append("<p style=\"margin:0 0 14px;font-size:15px;line-height:1.65;color:#24343f;\">").append(text).append("</p>\n");
  }
  String footer=last<paragraphs.length?safe(paragraphs[last].strip()).replace("\n","<br>"):"";
  String preview=paragraphs.length>2?paragraphs[1].strip():paragraphs[0].strip();
  String heading=title;
  return SLOT.matcher(PAGE).replaceAll(slot->Matcher.quoteReplacement(switch(slot.group(1)){
   case "title"->safe(heading);
   case "preview"->safe(preview);
   case "site"->safe(site);
   case "content"->content.toString();
   case "footer"->footer;
   default->"";
  }));
 }
 private static String safe(String text){
  return HtmlUtils.htmlEscape(text,"UTF-8");
 }
 private static String load(){
  try(var in=CustomerEmailLayout.class.getResourceAsStream("/mail/customer-email.html")){
   if(in==null)throw new IOException("mail/customer-email.html is missing");
   return new String(in.readAllBytes(),StandardCharsets.UTF_8);
  }catch(IOException e){
   throw new UncheckedIOException(e);
  }
 }
}

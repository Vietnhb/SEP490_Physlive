package com.example.backend.config;
import org.springframework.boot.context.properties.ConfigurationProperties;
@ConfigurationProperties(prefix="physlive.customer-email")
public record CustomerEmailProperties(boolean enabled,String edgeUrl,String bridgeSecret,String webhookSecret,String resendKey,String from) {
 public CustomerEmailProperties {edgeUrl=edgeUrl==null?"":edgeUrl.trim();bridgeSecret=bridgeSecret==null?"":bridgeSecret.trim();webhookSecret=webhookSecret==null?"":webhookSecret.trim();resendKey=resendKey==null?"":resendKey.trim();from=from==null?"":from.trim();}
 /** The backend holds the Resend key itself, so mail does not pass through the Supabase function. */
 public boolean direct(){return !resendKey.isBlank()&&!from.isBlank();}
 public boolean configured(){return enabled&&(direct()||!edgeUrl.isBlank()&&bridgeSecret.length()>=32&&!webhookSecret.isBlank());}
}

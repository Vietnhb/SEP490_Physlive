package com.example.backend.system.school.service;
import com.example.backend.system.realtime.controller.RealtimeChangePublisher;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import static org.junit.jupiter.api.Assertions.*;import static org.mockito.Mockito.*;import static org.mockito.ArgumentMatchers.*;
class CustomerEmailWebhookTest {
 final NamedParameterJdbcTemplate jdbc=mock(NamedParameterJdbcTemplate.class);final ObjectMapper json=new ObjectMapper();
 final CustomerEmailWebhook webhook=new CustomerEmailWebhook(jdbc,json,mock(RealtimeChangePublisher.class),mock(PlatformTransactionManager.class));
 @Test void duplicateEventIsNotAppliedAgain(){when(jdbc.queryForObject(anyString(),anyMap(),eq(Boolean.class))).thenReturn(true);webhook.handle("evt_duplicate",new byte[0]);verify(jdbc,never()).update(anyString(),anyMap());}
 @Test void validatesAddressesAndDeliveryPrecedence(){assertFalse(CustomerEmailService.validAddress("a@example.invalid"));assertFalse(CustomerEmailService.validAddress("a@example.com\r\nBcc: victim@example.com"));assertTrue(CustomerEmailService.validAddress("school@example.com"));assertTrue(CustomerEmailWebhook.RANK.get("email.bounced")>CustomerEmailWebhook.RANK.get("email.delivered"));}
}

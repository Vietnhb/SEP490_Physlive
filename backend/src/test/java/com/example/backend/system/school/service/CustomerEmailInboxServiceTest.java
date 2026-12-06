package com.example.backend.system.school.service;
import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
class CustomerEmailInboxServiceTest {
 final CustomerContactService contacts=mock(CustomerContactService.class);
 final NamedParameterJdbcTemplate jdbc=mock(NamedParameterJdbcTemplate.class);
 final CustomerEmailInboxService service=new CustomerEmailInboxService(contacts,jdbc);
 CustomerEmailInboxServiceTest(){var actor=new User();actor.setId(7);when(contacts.manager()).thenReturn(actor);}
 @Test void rejectsUnknownDeliveryAndReversedDates(){
  assertThrows(ApiException.class,()->service.list(new CustomerEmailInboxService.MailFilter("","INVALID",null,null,null),0,10));
  assertThrows(ApiException.class,()->service.list(new CustomerEmailInboxService.MailFilter("","",null,LocalDate.of(2026,12,1),LocalDate.of(2026,1,1)),0,10));verifyNoInteractions(jdbc);
 }
 @Test void permissionIsCheckedBeforeReadingAnyMail(){when(contacts.manager()).thenThrow(ApiException.forbidden("Denied"));assertThrows(ApiException.class,()->service.list(new CustomerEmailInboxService.MailFilter("","",null,null,null),0,10));verifyNoInteractions(jdbc);}
}

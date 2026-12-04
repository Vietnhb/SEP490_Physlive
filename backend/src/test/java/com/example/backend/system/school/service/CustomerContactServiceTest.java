package com.example.backend.system.school.service;
import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.*;
import com.example.backend.system.account.service.CurrentUserService;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
class CustomerContactServiceTest {
 final CurrentUserService current=mock(CurrentUserService.class);final NamedParameterJdbcTemplate jdbc=mock(NamedParameterJdbcTemplate.class);
 final CustomerContactService service=new CustomerContactService(current,jdbc);final UUID schoolId=UUID.randomUUID();final User actor=new User();
 @BeforeEach void setup(){var role=new Role();role.setName("MANAGER");actor.setId(7);actor.setFullName("Manager A");actor.setRole(role);actor.setActive(true);when(current.requireCurrentUser()).thenReturn(actor);}
 void school(){when(jdbc.query(anyString(),anyMap(),eq(CustomerContactService.SCHOOL))).thenReturn(List.of(new CustomerContactService.SchoolInfo(schoolId,"School","S1","School Admin","school@example.com","0900000000")));}
 @Test void onlyActiveManagersCanReadSchoolContact(){for(var name:List.of("ADMIN","SCHOOL","STAFF","STUDENT","REVIEWER")){actor.getRole().setName(name);assertThrows(ApiException.class,()->service.school(schoolId));}actor.getRole().setName("MANAGER");actor.setActive(false);assertThrows(ApiException.class,()->service.school(schoolId));verifyNoInteractions(jdbc);}
 @Test void returnsSchoolContact(){school();assertEquals("school@example.com",service.school(schoolId).email());}
 @Test void missingSchoolIsNotFound(){when(jdbc.query(anyString(),anyMap(),eq(CustomerContactService.SCHOOL))).thenReturn(List.of());assertThrows(ApiException.class,()->service.school(schoolId));}
}

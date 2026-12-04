package com.example.backend.system.school.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.service.CurrentUserService;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class CustomerContactService {
 private final CurrentUserService current;
 private final NamedParameterJdbcTemplate jdbc;
 public record SchoolInfo(UUID id,String name,String code,String contactName,String email,String phone) {}
 static final RowMapper<SchoolInfo> SCHOOL=(r,i)->new SchoolInfo(r.getObject("id",UUID.class),r.getString("name"),r.getString("code"),r.getString("contact_name"),r.getString("email"),r.getString("phone_number"));
 com.example.backend.system.account.model.entity.User manager(){
  var user=current.requireCurrentUser();
  if(user.getRole()==null || !"MANAGER".equals(user.getRole().getName()) || !Boolean.TRUE.equals(user.getActive()) || user.isSuspendedReadOnly())
   throw ApiException.forbidden("Chỉ Manager đang hoạt động được xem thông tin liên hệ trường.");
  return user;
 }
 SchoolInfo schoolInfo(UUID id){
  return jdbc.query("""
   SELECT s.id,s.name,s.code,s.phone_number,m.full_name AS contact_name,
    coalesce(nullif(trim(s.contact_email),''),m.email) AS email
   FROM schools s LEFT JOIN LATERAL (
    SELECT u.full_name,u.email FROM users u JOIN roles r ON r.id=u.role_id
    WHERE u.school_id=s.id AND r.name='SCHOOL' AND u.active=true ORDER BY u.id LIMIT 1
   ) m ON true WHERE s.id=:schoolId
   """,Map.of("schoolId",id),SCHOOL).stream().findFirst().orElseThrow(()->ApiException.notFound("Không tìm thấy trường học."));
 }
 /** The school's name, code and who to reach there, for the manager's email log dialog. */
 @Transactional(readOnly=true)
 public SchoolInfo school(UUID schoolId){
  manager();
  return schoolInfo(schoolId);
 }
}

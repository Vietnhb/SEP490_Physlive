package com.example.backend.system.school.dto;
import java.time.Instant;import java.util.*;
public final class CustomerEmailContracts {
 private CustomerEmailContracts(){}
 public record Mail(UUID id,String actorName,String recipient,String subject,String body,String reason,String status,String lastError,int attempts,Instant createdAt,Instant sentAt,Instant statusAt){}
 public record Page(List<Mail> items,long totalElements,int page,int size,int totalPages,boolean configured){}
}

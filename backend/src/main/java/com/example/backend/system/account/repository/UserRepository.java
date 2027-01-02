package com.example.backend.system.account.repository;

import com.example.backend.system.account.model.entity.User;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface UserRepository extends JpaRepository<User, Integer>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<User> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> findByIdForUpdate(@Param("id") Integer id);
    Optional<User> findFirstByEmailIgnoreCase(String email);
    List<User> findBySchoolId(UUID schoolId);

    /** The accounts of these lower-case addresses, read together. */
    @Query("select u from User u where lower(u.email) in :emails")
    List<User> findByEmails(@Param("emails") java.util.Collection<String> emails);

    /** The same, held until the transaction ends and taken in one order, so two imports never wait for each other. */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where lower(u.email) in :emails and u.school.id = :schoolId order by u.id")
    List<User> findByEmailsForUpdate(@Param("schoolId") UUID schoolId, @Param("emails") java.util.Collection<String> emails);

    /** Who leads the physics department of a school: one account at most is meant to, a locked one still does. */
    @Query("select u.id from User u join u.permissions p where u.school.id = :schoolId and p.permission.code = 'DEPARTMENT_HEAD_PHYSICS' order by u.id")
    List<Integer> findDepartmentHeads(@Param("schoolId") UUID schoolId);

    /** Whether someone can review what teachers share inside the school now: a suspended head cannot. */
    @Query("select count(u) > 0 from User u join u.permissions p where u.school.id = :schoolId and u.active = true and p.permission.code = 'DEPARTMENT_HEAD_PHYSICS'")
    boolean hasWorkingDepartmentHead(@Param("schoolId") UUID schoolId);

    @Query("select count(u) from User u where u.school.id = :schoolId and u.role.name = 'STUDENT' and (u.active = true or u.active is null)")
    long countActiveStudents(@Param("schoolId") UUID schoolId);

    @Query("select count(u) from User u where u.school.id = :schoolId and u.role.name = :roleName and (u.active = true or u.active is null)")
    long countReportAccounts(@Param("schoolId") UUID schoolId, @Param("roleName") String roleName);

    /** What decides whether work can be given to someone, read for a whole class at once. */
    interface Recipient { Integer getId(); String getRole(); UUID getSchoolId(); }
    @Query("select u.id as id, r.name as role, s.id as schoolId from User u left join u.role r left join u.school s where u.id in :ids")
    java.util.List<Recipient> findRecipients(@org.springframework.data.repository.query.Param("ids") java.util.Collection<Integer> ids);

    /** Only who they are: the whole row also carries the avatar, tens of kilobytes a person. */
    interface PersonName { Integer getId(); String getFullName(); }
    @Query("select u.id as id, u.fullName as fullName from User u where u.id in :ids")
    java.util.List<PersonName> findNames(@org.springframework.data.repository.query.Param("ids") java.util.Collection<Integer> ids);

    interface RoleCount { String getRole(); Boolean getActive(); long getTotal(); }
    @Query("select r.name as role, u.active as active, count(u) as total from User u left join u.role r where (:schoolId is null or u.school.id = :schoolId) group by r.name, u.active")
    List<RoleCount> accountCounts(@Param("schoolId") UUID schoolId);

    /**
     * Read on every authenticated request (JwtFilter), so the role, school and permissions it always needs come in
     * the same statement: one round trip to the database instead of four.
     */
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"role", "school", "permissions"})
    Optional<User> findByEmail(String email);

    /**
     * Count users by school, role, and active status.
     * Used to enforce "1 SCHOOL per school" constraint.
     */
    @Query("SELECT COUNT(u) FROM User u JOIN u.role r WHERE u.school.id = :schoolId AND r.name = :roleName AND u.active = :active")
    long countBySchoolIdAndRoleNameAndActive(
        @Param("schoolId") UUID schoolId,
        @Param("roleName") String roleName,
        @Param("active") Boolean active
    );

    /** Hands back the shares, complaints and law gaps a reviewer had taken and not finished, for another one to take. */
    @org.springframework.data.jpa.repository.Modifying
    @Query("update LibraryItem i set i.assignedTo = null where i.assignedTo.id = :userId")
    void releaseShares(@Param("userId") Integer userId);

    @org.springframework.data.jpa.repository.Modifying
    @Query("update SupportItem s set s.assignedTo = null where s.assignedTo.id = :userId and s.status <> com.example.backend.system.support.model.enums.SupportStatus.RESOLVED")
    void releaseComplaints(@Param("userId") Integer userId);

    @org.springframework.data.jpa.repository.Modifying
    @Query("update LawGap g set g.assignedToId = null, g.assignedAt = null where g.assignedToId = :userId and g.status = 'OPEN'")
    void releaseLawGaps(@Param("userId") Long userId);

    /** Closes the appeals still waiting against a suspension that is being lifted. */
    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query("""
            update AccountAppeal a set a.status = 'APPROVED', a.resolutionNote = :note, a.resolvedAt = :at
            where a.suspensionId = :suspensionId and a.status = 'PENDING'
            """)
    int grantOpenAppeals(@org.springframework.data.repository.query.Param("suspensionId") java.util.UUID suspensionId,
                         @org.springframework.data.repository.query.Param("note") String note,
                         @org.springframework.data.repository.query.Param("at") java.time.Instant at);
}

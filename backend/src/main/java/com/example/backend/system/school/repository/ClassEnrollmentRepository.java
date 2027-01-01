package com.example.backend.system.school.repository;

import com.example.backend.system.school.model.entity.ClassEnrollment;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface ClassEnrollmentRepository extends JpaRepository<ClassEnrollment, UUID> {
    
    interface StudentClassCount { long getTotal(); }

    @Query("SELECT COUNT(DISTINCT e.schoolClass.id) AS total FROM ClassEnrollment e WHERE e.schoolClass.school.id = :schoolId AND e.schoolClass.isActive = true AND e.status = 'ACTIVE' GROUP BY e.student.id")
    List<StudentClassCount> activeClassCountsPerStudent(@Param("schoolId") UUID schoolId);

    interface ClassCount {
        UUID getClassId();
        long getTotal();
    }

    @Query("SELECT e.schoolClass.id AS classId, COUNT(e) AS total FROM ClassEnrollment e WHERE e.schoolClass.id IN :classIds AND e.status = 'ACTIVE' GROUP BY e.schoolClass.id")
    List<ClassCount> countActiveByClasses(@Param("classIds") java.util.Collection<UUID> classIds);

    @Query("SELECT e.schoolClass.id AS classId, COUNT(DISTINCT e.student.id) AS total FROM ClassEnrollment e WHERE e.schoolClass.id IN :classIds GROUP BY e.schoolClass.id")
    List<ClassCount> countHistoricalByClasses(@Param("classIds") java.util.Collection<UUID> classIds);

    @Query("SELECT COUNT(e) FROM ClassEnrollment e WHERE e.schoolClass.id = :classId AND e.status = 'ACTIVE'")
    long countActiveByClass(@Param("classId") UUID classId);

    /**
     * Find student's active enrollment in a specific school year.
     */
    @Query("SELECT e FROM ClassEnrollment e WHERE e.student.id = :studentId AND e.schoolYear = :schoolYear AND e.status = 'ACTIVE'")
    Optional<ClassEnrollment> findActiveEnrollment(@Param("studentId") Integer studentId, @Param("schoolYear") String schoolYear);

    @Query("SELECT e FROM ClassEnrollment e WHERE e.student.id = :studentId AND e.status = 'ACTIVE'")
    List<ClassEnrollment> findActiveEnrollmentsByStudentId(@Param("studentId") Integer studentId);
    
    /**
     * Find all enrollments for a class.
     */
    @Query("SELECT e FROM ClassEnrollment e WHERE e.schoolClass.id = :classId")
    List<ClassEnrollment> findByClassId(@Param("classId") UUID classId);
    
    /**
     * Find all active students in a class.
     */
    @Query("SELECT e FROM ClassEnrollment e WHERE e.schoolClass.id = :classId AND e.status = 'ACTIVE'")
    List<ClassEnrollment> findActiveStudentsByClassId(@Param("classId") UUID classId);
    
    @Query("SELECT e FROM ClassEnrollment e WHERE e.schoolClass.id IN :classIds AND e.status = 'ACTIVE'")
    List<ClassEnrollment> findActiveStudentsByClassIds(@Param("classIds") java.util.Collection<UUID> classIds);

    interface Placement { Integer getStudentId(); String getSchoolYear(); }
    /** Which of these students are in a class now, and for which school year. */
    @Query("SELECT e.student.id AS studentId, e.schoolYear AS schoolYear FROM ClassEnrollment e WHERE e.student.id IN :studentIds AND e.status = 'ACTIVE'")
    List<Placement> findPlacements(@Param("studentIds") java.util.Collection<Integer> studentIds);

    @Query("SELECT e.student.id FROM ClassEnrollment e WHERE e.schoolClass.id = :classId AND e.status = 'ACTIVE'")
    java.util.Set<Integer> findActiveStudentIdsByClassId(@Param("classId") UUID classId);

    /** Which of these students the teacher teaches now: enrolled in a class of the school that the teacher is assigned to. */
    @Query("SELECT DISTINCT e.student.id FROM ClassEnrollment e, ClassTeacherAssignment a WHERE a.schoolClass = e.schoolClass AND a.isActive = true "
            + "AND a.teacher.id = :teacherId AND e.schoolClass.school.id = :schoolId AND e.status = 'ACTIVE' AND e.student.id IN :studentIds")
    java.util.Set<Integer> findTaughtStudentIds(@Param("teacherId") Integer teacherId, @Param("schoolId") UUID schoolId,
            @Param("studentIds") java.util.Collection<Integer> studentIds);

    @Query("SELECT COUNT(DISTINCT e.student.id) FROM ClassEnrollment e WHERE e.schoolClass.school.id = :schoolId AND e.status = 'ACTIVE'")
    Long countActiveStudentsBySchoolId(@Param("schoolId") UUID schoolId);

    boolean existsBySchoolClassIdAndStudentId(UUID classId, Integer studentId);

    java.util.Optional<ClassEnrollment> findBySchoolClassIdAndStudentIdAndStatus(UUID classId, Integer studentId, ClassEnrollment.EnrollmentStatus status);

    @Query("select e.student.id from ClassEnrollment e where e.schoolClass.school.id = :schoolId and e.schoolYear = :year and e.status = 'ACTIVE'")
    java.util.Set<Integer> placedStudents(@Param("schoolId") UUID schoolId, @Param("year") String year);
}

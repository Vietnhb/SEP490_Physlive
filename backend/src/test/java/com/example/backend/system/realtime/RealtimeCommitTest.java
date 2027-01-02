package com.example.backend.system.realtime;

import com.example.backend.system.realtime.controller.RealtimeEvents;
import com.example.backend.system.realtime.controller.RealtimeChangePublisher;
import com.example.backend.system.realtime.dto.RealtimeEvent;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.*;
import org.springframework.transaction.*;
import org.springframework.transaction.support.*;
import org.springframework.test.util.ReflectionTestUtils;
import static org.junit.jupiter.api.Assertions.*;

class RealtimeCommitTest {
    @Configuration @org.springframework.transaction.annotation.EnableTransactionManagement static class Config {
        @Bean RealtimeEvents events() { return new RealtimeEvents(); }
        @Bean RealtimeChangePublisher publisher(org.springframework.context.ApplicationEventPublisher events) { return new RealtimeChangePublisher(events); }
        @Bean PlatformTransactionManager transactions() { return new AbstractPlatformTransactionManager() {
            protected Object doGetTransaction() { return new Object(); }
            protected void doBegin(Object transaction, TransactionDefinition definition) { /* no resource to bind: only the synchronization callbacks are under test */ }
            protected void doCommit(DefaultTransactionStatus status) { /* nothing to commit: the test watches what runs after commit */ }
            protected void doRollback(DefaultTransactionStatus status) { /* nothing to undo: the test watches what is skipped on rollback */ }
        }; }
    }
    @Test void transactionalChangesArePublishedOnlyAfterSuccessfulCommit() {
        try (var context = new AnnotationConfigApplicationContext(Config.class)) {
            var revision = (AtomicLong) ReflectionTestUtils.getField(context.getBean(RealtimeEvents.class), "revision");
            long start = revision.get();
            var transactions = new TransactionTemplate(context.getBean(PlatformTransactionManager.class));
            transactions.executeWithoutResult(status -> {
                context.getBean(RealtimeChangePublisher.class).changed("/api/appeals");
                assertEquals(start, revision.get());
            });
            assertEquals(start + 1, revision.get());
            assertEquals(1, context.getBean(RealtimeEvents.class).currentSupportRevision());
            transactions.executeWithoutResult(status -> {
                context.getBean(RealtimeChangePublisher.class).changed("/api/appeals");
                status.setRollbackOnly();
            });
            assertEquals(start + 1, revision.get());
            context.publishEvent(new RealtimeEvent.Change("/api/library/1", "test"));
            assertEquals(start + 2, revision.get());
            assertEquals(1, context.getBean(RealtimeEvents.class).currentSupportRevision(), "Library updates must not force an inbox reload");
        }
    }
}

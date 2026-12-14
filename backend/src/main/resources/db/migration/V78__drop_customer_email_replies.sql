-- School replies to reminder emails are no longer received or shown; the email log keeps only what was sent
-- and its delivery events. Read receipts reference replies, so they go first.
DROP TABLE IF EXISTS school_customer_email_reads;
DROP TABLE IF EXISTS school_customer_email_replies;

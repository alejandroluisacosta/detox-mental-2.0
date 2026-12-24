-- =====================================================
-- Detox Mental Database Schema Migration
-- Version: 024 - Idea Threads
-- Description: A named, straight line of Journal Entries (Steps).
--              Steps are ordered by their entries' created_at; there is
--              no position column. The thread's Topics are the source of
--              truth and are mirrored onto every Step's own topics.
-- =====================================================

CREATE TABLE journal_threads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL,
    name TEXT NOT NULL,
    topics TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    latest_activity_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_journal_threads_user_id
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT journal_threads_name_not_empty
        CHECK (LENGTH(TRIM(name)) > 0)
);

CREATE INDEX idx_journal_threads_user_activity
    ON journal_threads(user_id, latest_activity_at DESC);

-- A single reference, so an entry is in at most one thread. Deleting a
-- thread keeps its entries as ordinary Journal Entries.
ALTER TABLE journal_entries
    ADD COLUMN thread_id UUID
        CONSTRAINT fk_journal_entries_thread_id
        REFERENCES journal_threads(id)
        ON DELETE SET NULL;

CREATE INDEX idx_journal_entries_thread_id
    ON journal_entries(thread_id, created_at, id)
    WHERE thread_id IS NOT NULL;

-- =====================================================
-- END OF MIGRATION
-- =====================================================

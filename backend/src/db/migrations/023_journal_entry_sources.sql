-- =====================================================
-- Detox Mental Database Schema Migration
-- Version: 023 - Journal entry Sources
-- Description: The book or podcast episode a journal entry draws on.
--              One optional row per entry; it lives and dies with its entry.
-- =====================================================

CREATE TABLE journal_entry_sources (
    entry_id UUID PRIMARY KEY,
    -- Set by the server from the entry's Books / Podcasts topic.
    kind TEXT NOT NULL,
    -- Book title, or podcast show.
    title TEXT,
    -- Books only.
    author TEXT,
    -- Podcasts only.
    episode TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_journal_entry_sources_entry_id
        FOREIGN KEY (entry_id)
        REFERENCES journal_entries(id)
        ON DELETE CASCADE,

    CONSTRAINT journal_entry_sources_kind_valid
        CHECK (kind IN ('book', 'podcast'))
);

-- =====================================================
-- END OF MIGRATION
-- =====================================================

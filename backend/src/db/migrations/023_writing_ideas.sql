-- =====================================================
-- Detox Mental Database Schema Migration
-- Version: 023 - Writing Ideas
-- Description: Short lines a user saves to write a Journal Entry about
--              later. Private to the user; nothing else reads this table.
-- =====================================================

CREATE TABLE writing_ideas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_writing_ideas_user_id
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT writing_ideas_content_length
        CHECK (LENGTH(TRIM(content)) > 0 AND LENGTH(content) <= 280)
);

CREATE INDEX idx_writing_ideas_user_created
    ON writing_ideas (user_id, created_at DESC);

-- =====================================================
-- END OF MIGRATION
-- =====================================================

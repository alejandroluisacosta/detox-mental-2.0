-- =====================================================
-- Detox Mental Database Schema Migration
-- Version: 024 - Monthly Reflections
-- Description: One generated Monthly Reflection per user per month.
--              Later slices add columns (highlights, goals, socratic,
--              concern, exercises).
-- =====================================================

CREATE TABLE monthly_reflections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL,
    -- Calendar month in Europe/Madrid, as YYYY-MM.
    month TEXT NOT NULL,
    locale TEXT NOT NULL,
    generation_count INTEGER NOT NULL DEFAULT 1,
    opening TEXT NOT NULL,
    body TEXT NOT NULL,
    -- Snapshot of the month's entries sent to the model, in date order:
    -- [{"id": uuid, "day": day of month, "topics": [text]}]. Entry IDs are
    -- not foreign keys, so deleting an entry leaves the snapshot intact.
    entries JSONB NOT NULL DEFAULT '[]'::jsonb,
    -- Recurring Patterns with their resolved entry IDs:
    -- [{"title": text, "detail": text, "entryIds": [uuid]}].
    patterns JSONB NOT NULL DEFAULT '[]'::jsonb,
    model_id TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_monthly_reflections_user_id
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT monthly_reflections_month_format
        CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),

    CONSTRAINT monthly_reflections_generation_count_positive
        CHECK (generation_count >= 1),

    CONSTRAINT monthly_reflections_opening_not_empty
        CHECK (LENGTH(TRIM(opening)) > 0),

    CONSTRAINT monthly_reflections_body_not_empty
        CHECK (LENGTH(TRIM(body)) > 0),

    CONSTRAINT monthly_reflections_entries_is_array
        CHECK (jsonb_typeof(entries) = 'array'),

    CONSTRAINT monthly_reflections_patterns_is_array
        CHECK (jsonb_typeof(patterns) = 'array'),

    CONSTRAINT monthly_reflections_user_month_unique
        UNIQUE (user_id, month)
);

-- =====================================================
-- END OF MIGRATION
-- =====================================================

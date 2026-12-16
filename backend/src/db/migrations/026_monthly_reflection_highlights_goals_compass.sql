-- =====================================================
-- Detox Mental Database Schema Migration
-- Version: 026 - Monthly Reflection highlights, Goal progress and
--              Compass suggestions
-- Description: Highlighted Entries link to their entry with ON DELETE
--              SET NULL, so the quote survives the entry. Goal progress is
--              a JSONB snapshot. Compass suggestions can now come from a
--              Monthly Reflection as well as from a weekly summary.
-- =====================================================

CREATE TABLE monthly_reflection_highlights (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reflection_id UUID NOT NULL,
    user_id UUID NOT NULL,
    position INTEGER NOT NULL,
    -- NULL once the entry is deleted; the quote and date stay.
    entry_id UUID,
    -- The entry's calendar date in Europe/Madrid.
    entry_date DATE NOT NULL,
    quote TEXT NOT NULL,
    reason TEXT NOT NULL,
    why TEXT NOT NULL,

    CONSTRAINT fk_monthly_reflection_highlights_reflection_id
        FOREIGN KEY (reflection_id)
        REFERENCES monthly_reflections(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_monthly_reflection_highlights_user_id
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_monthly_reflection_highlights_entry_id
        FOREIGN KEY (entry_id)
        REFERENCES journal_entries(id)
        ON DELETE SET NULL,

    CONSTRAINT monthly_reflection_highlights_reason_valid
        CHECK (reason IN ('pattern', 'standout')),

    CONSTRAINT monthly_reflection_highlights_quote_not_empty
        CHECK (LENGTH(TRIM(quote)) > 0),

    CONSTRAINT monthly_reflection_highlights_why_not_empty
        CHECK (LENGTH(TRIM(why)) > 0),

    CONSTRAINT monthly_reflection_highlights_position_unique
        UNIQUE (reflection_id, position)
);

CREATE INDEX idx_monthly_reflection_highlights_entry
    ON monthly_reflection_highlights (entry_id);

-- Goal progress: [{"goalId": uuid, "goal": text, "status": "advanced" |
-- "no_news", "line": text, "evidence": text | null}]. "goal" snapshots the
-- Goal's text so the progress still reads after the Goal changes.
ALTER TABLE monthly_reflections
    ADD COLUMN goals JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD CONSTRAINT monthly_reflections_goals_is_array
        CHECK (jsonb_typeof(goals) = 'array');

-- A suggestion belongs to exactly one weekly summary or Monthly Reflection.
ALTER TABLE compass_suggestions
    ALTER COLUMN summary_id DROP NOT NULL,
    ADD COLUMN monthly_reflection_id UUID,
    ADD CONSTRAINT fk_compass_suggestions_monthly_reflection_id
        FOREIGN KEY (monthly_reflection_id)
        REFERENCES monthly_reflections(id)
        ON DELETE CASCADE,
    ADD CONSTRAINT compass_suggestions_one_source
        CHECK (num_nonnulls(summary_id, monthly_reflection_id) = 1);

CREATE INDEX idx_compass_suggestions_monthly_reflection_status
    ON compass_suggestions (monthly_reflection_id, status);

-- =====================================================
-- END OF MIGRATION
-- =====================================================

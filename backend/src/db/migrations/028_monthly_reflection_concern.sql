-- =====================================================
-- Detox Mental Database Schema Migration
-- Version: 028 - Monthly reflection Concern Flag
-- Description: Call 1 can flag a month as very hard. A flagged
--              reflection stores the flag and nothing else: no
--              reflection text and no Recurring Patterns.
-- =====================================================

ALTER TABLE monthly_reflections
    ADD COLUMN concern BOOLEAN NOT NULL DEFAULT FALSE;

-- A flagged reflection has no text, so the text checks only apply when
-- the flag is not set. Existing rows all have concern = FALSE and text.
ALTER TABLE monthly_reflections
    DROP CONSTRAINT monthly_reflections_opening_not_empty,
    DROP CONSTRAINT monthly_reflections_body_not_empty;

ALTER TABLE monthly_reflections
    ADD CONSTRAINT monthly_reflections_opening_not_empty
        CHECK (concern OR LENGTH(TRIM(opening)) > 0),
    ADD CONSTRAINT monthly_reflections_body_not_empty
        CHECK (concern OR LENGTH(TRIM(body)) > 0),
    ADD CONSTRAINT monthly_reflections_concern_stores_nothing_else
        CHECK (NOT concern OR (opening = '' AND body = '' AND patterns = '[]'::jsonb));

-- =====================================================
-- END OF MIGRATION
-- =====================================================

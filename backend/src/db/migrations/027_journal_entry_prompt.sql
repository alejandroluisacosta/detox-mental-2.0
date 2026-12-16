-- =====================================================
-- Detox Mental Database Schema Migration
-- Version: 027 - Journal entry prompt and Socratic Question
-- Description: The question a Write-composer entry answers, and the
--              Socratic Question stored on a Monthly Reflection.
--              Both are nullable, so existing rows and the currently
--              deployed code keep working.
-- =====================================================

ALTER TABLE journal_entries
    ADD COLUMN prompt TEXT;

ALTER TABLE journal_entries
    ADD CONSTRAINT journal_entries_prompt_length
        CHECK (prompt IS NULL OR (LENGTH(TRIM(prompt)) > 0 AND LENGTH(prompt) <= 500));

ALTER TABLE monthly_reflections
    ADD COLUMN socratic_question TEXT;

ALTER TABLE monthly_reflections
    ADD CONSTRAINT monthly_reflections_socratic_question_not_empty
        CHECK (socratic_question IS NULL OR LENGTH(TRIM(socratic_question)) > 0);

-- =====================================================
-- END OF MIGRATION
-- =====================================================

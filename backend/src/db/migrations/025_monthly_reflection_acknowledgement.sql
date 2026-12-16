-- =====================================================
-- Detox Mental Database Schema Migration
-- Version: 025 - Monthly reflection acknowledgement
-- Description: One row per user who acknowledged, once, that monthly
--              reflections are not therapy. Absence means not yet.
-- =====================================================

CREATE TABLE monthly_reflection_acknowledgements (
    user_id UUID PRIMARY KEY,
    acknowledged_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_monthly_reflection_acknowledgements_user_id
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);

-- =====================================================
-- END OF MIGRATION
-- =====================================================

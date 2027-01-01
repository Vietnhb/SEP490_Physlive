ALTER TABLE support_items ADD COLUMN IF NOT EXISTS law_gap_id uuid REFERENCES law_gaps(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_support_items_law_gap ON support_items (law_gap_id) WHERE law_gap_id IS NOT NULL;

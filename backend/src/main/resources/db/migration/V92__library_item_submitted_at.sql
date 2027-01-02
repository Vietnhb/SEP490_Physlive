-- When the author last sent the item to the community review; empty for items sent before this column existed.
ALTER TABLE library_items ADD COLUMN submitted_at timestamptz;

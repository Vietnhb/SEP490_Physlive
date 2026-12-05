-- Where a copy saved from a shared simulation came from: the original item (cleared if it is later removed) and its
-- author and school as they were named when the copy was made, so the credit stays even after renames or removal.
ALTER TABLE library_items
 ADD COLUMN cloned_from_id uuid REFERENCES library_items(id) ON DELETE SET NULL,
 ADD COLUMN origin_author_name varchar(255),
 ADD COLUMN origin_school_name varchar(255);

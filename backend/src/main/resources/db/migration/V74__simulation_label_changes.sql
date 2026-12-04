-- When a saved simulation is checked again against the current law catalogues (after a reviewer approves a topic
-- or decides a law gap) and its label changes, the change is kept here so the owner's bell can tell them.
CREATE TABLE simulation_label_changes (
 id uuid PRIMARY KEY,
 simulation_id uuid NOT NULL REFERENCES simulations(id) ON DELETE CASCADE,
 owner_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 library_item_id uuid REFERENCES library_items(id) ON DELETE SET NULL,
 title varchar(255),
 from_status varchar(32) NOT NULL,
 to_status varchar(32) NOT NULL,
 reason varchar(200) NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_simulation_label_changes_owner ON simulation_label_changes(owner_id, changed_at DESC);
ALTER TABLE simulation_label_changes ENABLE ROW LEVEL SECURITY;

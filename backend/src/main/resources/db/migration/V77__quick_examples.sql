-- The quick examples on the simulation workspace ("Ví dụ mô tả nhanh"), kept by the admin instead of in the code.
-- At most four; each names its topic and shows either a built-in drawing (glyph) or a small uploaded picture.
CREATE TABLE quick_examples (
 id uuid PRIMARY KEY,
 position integer NOT NULL,
 label varchar(80) NOT NULL,
 text varchar(1500) NOT NULL,
 topic varchar(64),
 glyph varchar(32),
 image bytea,
 image_type varchar(32),
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by integer REFERENCES users(id) ON DELETE SET NULL,
 CONSTRAINT ck_quick_example_image_size CHECK (image IS NULL OR octet_length(image) BETWEEN 1 AND 102400),
 CONSTRAINT ck_quick_example_image_type CHECK (image_type IS NULL OR image_type IN ('image/png','image/jpeg','image/webp','image/svg+xml'))
);
ALTER TABLE quick_examples ENABLE ROW LEVEL SECURITY;
-- the four examples the workspace has shown so far
INSERT INTO quick_examples(id, position, label, text, topic, glyph) VALUES
 ('6a7e2b10-4c1d-4f00-9a01-000000000001', 1, 'Ba con lắc đơn', '3 con lắc đơn có chiều dài dây 1.5 m, vật nặng 0.5 kg được kéo lệch góc 30 độ so với phương thẳng đứng rồi thả nhẹ không vận tốc đầu.', 'OSCILLATIONS', 'pendulum'),
 ('6a7e2b10-4c1d-4f00-9a01-000000000002', 2, 'Ô tô hãm phanh', 'Một ô tô đang chạy với vận tốc 15 m/s thì hãm phanh chuyển động chậm dần đều với gia tốc 2 m/s². Hãy mô phỏng chuyển động của xe cho đến khi dừng lại.', 'KINEMATICS', 'braking'),
 ('6a7e2b10-4c1d-4f00-9a01-000000000003', 3, 'Ném ngang', 'Ném một vật từ độ cao 20 m theo phương ngang với vận tốc đầu 15 m/s. Lấy gia tốc trọng trường g = 9.8 m/s², bỏ qua sức cản không khí.', 'KINEMATICS', 'projectile'),
 ('6a7e2b10-4c1d-4f00-9a01-000000000004', 4, 'Mạch điện nối tiếp và song song', 'Một nguồn điện có suất điện động 12 V và điện trở trong 1 Ω được nối với mạch ngoài gồm điện trở R1 = 4 Ω mắc nối tiếp với cụm hai điện trở R2 = 6 Ω và R3 = 3 Ω mắc song song với nhau. Hãy mô phỏng cường độ dòng điện trong mạch chính và dòng điện qua từng điện trở R2, R3.', 'ELECTRIC_CURRENT', 'circuit');

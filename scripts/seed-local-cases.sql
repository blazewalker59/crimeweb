-- Development fixture: Cases, people and Coverage over the v1 catalogue.
--
-- LOCAL ONLY. Extraction needs Workers AI, which has no local
-- implementation, so a fresh local D1 has media but no case graph. This
-- hand-links a slice of it so every surface has something to show:
--   - the ten verified cross-source Cases from the extraction benchmark
--     (scripts/benchmark-extraction.py TRUTH), i.e. real Convergence;
--   - single-source Cases, which are the ~95% that never converge;
--   - two Provisional Cases and three proposed links for /review.
--
-- Requires scripts/import-v1-catalogue.sql first (media_items FKs).
-- Idempotent: every insert is ON CONFLICT DO NOTHING.
--
-- Dates come from the import, so convergences are as they really aired.

INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_menendez','Menendez killings','Beverly Hills, California',1989,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_menendez_0','case_dev_menendez','Jose Menendez','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_menendez_1','case_dev_menendez','Kitty Menendez','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_menendez_2','case_dev_menendez','Lyle Menendez','perpetrator','import') ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_menendez_3','case_dev_menendez','Erik Menendez','perpetrator','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5737433','mi_5737433','case_dev_menendez',0.95,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5737433' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5685850','mi_5685850','case_dev_menendez',0.93,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5685850' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_preer','Murder of Leslie Preer','Chevy Chase, Maryland',NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_preer_0','case_dev_preer','Leslie Preer','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6606752','mi_6606752','case_dev_preer',0.88,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6606752' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6526732','mi_6526732','case_dev_preer',0.81,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6526732' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_idaho','University of Idaho killings','Moscow, Idaho',2022,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_idaho_0','case_dev_idaho','Bryan Kohberger','perpetrator','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6220206','mi_6220206','case_dev_idaho',0.9,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6220206' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6522407','mi_6522407','case_dev_idaho',0.92,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6522407' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_read','Death of John O''Keefe','Canton, Massachusetts',2022,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_read_0','case_dev_read','John O''Keefe','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_read_1','case_dev_read','Karen Read','suspect','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6335979','mi_6335979','case_dev_read',0.86,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6335979' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5684675','mi_5684675','case_dev_read',0.84,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5684675' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6331815','mi_6331815','case_dev_read',0.97,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6331815' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_ramsey','Murder of JonBenét Ramsey','Boulder, Colorado',1996,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_ramsey_0','case_dev_ramsey','JonBenét Ramsey','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5743590','mi_5743590','case_dev_ramsey',0.98,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5743590' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5941311','mi_5941311','case_dev_ramsey',0.96,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5941311' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_krug','Murder of Kristil Krug','Colorado',NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_krug_0','case_dev_krug','Kristil Krug','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6728257','mi_6728257','case_dev_krug',0.94,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6728257' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6512473','mi_6512473','case_dev_krug',0.62,'import','proposed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6512473' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_benefield','Killing of Doug Benefield','Florida',NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_benefield_0','case_dev_benefield','Ashley Benefield','perpetrator','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6425705','mi_6425705','case_dev_benefield',0.8,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6425705' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5743584','mi_5743584','case_dev_benefield',0.78,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5743584' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_sementilli','Murder of Fabio Sementilli','Woodland Hills, California',NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_sementilli_0','case_dev_sementilli','Fabio Sementilli','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6126527','mi_6126527','case_dev_sementilli',0.83,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6126527' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6125877','mi_6125877','case_dev_sementilli',0.85,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6125877' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_rossi','Nicholas Rossi fugitive case',NULL,NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_rossi_0','case_dev_rossi','Nicholas Rossi','perpetrator','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5743586','mi_5743586','case_dev_rossi',0.82,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5743586' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6864165','mi_6864165','case_dev_rossi',0.79,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6864165' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_swift','Murder of Karen Swift','Kentucky',NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_swift_0','case_dev_swift','Karen Swift','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5720649','mi_5720649','case_dev_swift',0.87,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5720649' AND extraction_status='pending';
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5720648','mi_5720648','case_dev_swift',0.88,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5720648' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_atrops','Murder of Deborah Atrops',NULL,1988,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_atrops_0','case_dev_atrops','Deborah Atrops','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6876393','mi_6876393','case_dev_atrops',0.9,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6876393' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_mills','Death of Patricia Leigh Mills','South Texas',NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_mills_0','case_dev_mills','Patricia Leigh Mills','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6889639','mi_6889639','case_dev_mills',0.88,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6889639' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_rocuba','Death of Melissa Rocuba',NULL,NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_rocuba_0','case_dev_rocuba','Melissa Rocuba','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6852374','mi_6852374','case_dev_rocuba',0.9,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6852374' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_hartsfield','Death of Joseph Hartsfield',NULL,2023,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_hartsfield_0','case_dev_hartsfield','Joseph Hartsfield','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_hartsfield_1','case_dev_hartsfield','Sarah Hartsfield','suspect','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6852475','mi_6852475','case_dev_hartsfield',0.86,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6852475' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_pettey','Poisoning of Hannah Pettey',NULL,NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_pettey_0','case_dev_pettey','Hannah Pettey','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6795468','mi_6795468','case_dev_pettey',0.84,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6795468' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_cooper','Murder of Ryan Cooper','Traer, Iowa',NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_cooper_0','case_dev_cooper','Ryan Cooper','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6742434','mi_6742434','case_dev_cooper',0.89,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6742434' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_bish','Murder of Molly Bish','Warren, Massachusetts',2000,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_bish_0','case_dev_bish','Molly Bish','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6752689','mi_6752689','case_dev_bish',0.95,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6752689' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_wimunc','Murder of Holly Wimunc','Fort Bragg, North Carolina',2008,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_wimunc_0','case_dev_wimunc','Holly Wimunc','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6660541','mi_6660541','case_dev_wimunc',0.93,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6660541' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_han','Han family murders','Santa Barbara, California',NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6725495','mi_6725495','case_dev_han',0.77,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6725495' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_schwartz','Murder of Steven Schwartz','Tarpon Springs, Florida',2014,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_schwartz_0','case_dev_schwartz','Steven Schwartz','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6641804','mi_6641804','case_dev_schwartz',0.92,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6641804' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_murdaugh','Murdaugh family murders','South Carolina',2021,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_murdaugh_0','case_dev_murdaugh','Alex Murdaugh','perpetrator','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6639069','mi_6639069','case_dev_murdaugh',0.9,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6639069' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_lawrence','Murder of Robin Lawrence','Springfield, Virginia',NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_lawrence_0','case_dev_lawrence','Robin Lawrence','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6623909','mi_6623909','case_dev_lawrence',0.91,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6623909' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_hunter','Death of Joanna Hunter',NULL,2011,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_hunter_0','case_dev_hunter','Joanna Hunter','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6759426','mi_6759426','case_dev_hunter',0.8,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6759426' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_petito','Death of Gabby Petito',NULL,2021,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_petito_0','case_dev_petito','Gabby Petito','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5957853','mi_5957853','case_dev_petito',0.97,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5957853' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_vallow','Lori Vallow Daybell murders','Idaho',NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_vallow_0','case_dev_vallow','Lori Vallow Daybell','perpetrator','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6029604','mi_6029604','case_dev_vallow',0.9,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6029604' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_howard','Death of Kendy Howard',NULL,NULL,0,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO case_people (id,case_id,name,role,provenance) VALUES ('cp_dev_howard_0','case_dev_howard','Kendy Howard','victim','import') ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_5474926','mi_5474926','case_dev_howard',0.9,'import','confirmed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_5474926' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_blood_brothers','Tulsa shooting (Blood Brothers)','Tulsa, Oklahoma',NULL,1,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6847934','mi_6847934','case_dev_blood_brothers',0.35,'import','proposed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6847934' AND extraction_status='pending';
INSERT INTO cases (id,display_title,location,occurred_year,is_provisional,enrichment_status,source_count_90d,created_at,updated_at) VALUES ('case_dev_four_shots','Trailer park robbery shooting','North Charleston, South Carolina',NULL,1,'none',0,unixepoch(),unixepoch()) ON CONFLICT DO NOTHING;
INSERT INTO coverage (id,media_item_id,case_id,confidence,provenance,status,created_at) VALUES ('cov_dev_6807470','mi_6807470','case_dev_four_shots',0.42,'import','proposed',unixepoch()) ON CONFLICT DO NOTHING;
UPDATE media_items SET extraction_status='extracted', extracted_at=unixepoch() WHERE id='mi_6807470' AND extraction_status='pending';

-- Heat inputs, exactly as src/server/ingest/heat.ts computes them.
UPDATE cases SET
  last_coverage_at = (
    SELECT max(m.released_at)
    FROM coverage cv JOIN media_items m ON m.id = cv.media_item_id
    WHERE cv.case_id = cases.id AND cv.status = 'confirmed'
  ),
  source_count_90d = (
    SELECT count(DISTINCT m.source_id)
    FROM coverage cv JOIN media_items m ON m.id = cv.media_item_id
    WHERE cv.case_id = cases.id
      AND cv.status = 'confirmed'
      AND m.released_at >= unixepoch() - 7776000
  )
WHERE cases.merged_into IS NULL;

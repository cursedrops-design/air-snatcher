-- Currency catalogue seed batch. Safe to rerun because it uses INSERT OR IGNORE.
INSERT OR IGNORE INTO payment_country_currencies(country_code,currency_code,is_default,enabled)
VALUES
('VN','VND',1,1),
('WF','XPF',1,1),
('EH','MAD',1,1),
('YE','YER',1,1),
('ZM','ZMW',1,1);

-- ============================================================================
-- Library Management System — Sample Seed Data (All 8 Tables)
-- ============================================================================

PRAGMA foreign_keys = ON;

-- 1. Authors
INSERT INTO Authors (author_name, email, country) VALUES
('Robert C. Martin',     'unclebob@cleancoder.com',  'USA'),
('Naguib Mahfouz',       'contact@mahfouz-estate.eg','Egypt'),
('Abraham Silberschatz', 'avi@yale-db.edu',          'USA'),
('Agatha Christie',      'info@agathachristie.uk',   'United Kingdom'),
('Yuval Noah Harari',    'contact@ynharari.com',     'Israel'),
('Andrew S. Tanenbaum',  'ast@cs.vu.nl',             'Netherlands'),
('Taha Hussein',         'archive@tahahussein.eg',   'Egypt'),
('Martin Kleppmann',     'martin@kleppmann.com',     'United Kingdom');

-- 2. Categories
INSERT INTO Categories (category_name, description) VALUES
('Computer Science',   'Programming, software engineering, databases, and systems architecture'),
('Classic Literature', 'Renowned Arabic and international novels and literary classics'),
('Mystery & Thriller', 'Detective fiction, suspense, and investigative stories'),
('History & Society',  'Human history, civilization studies, and social sciences'),
('Artificial Intelligence', 'Machine learning, data science, and intelligent systems'),
('Biography & Memoir', 'Life stories, autobiographies, and personal reflections');

-- 3. Publishers
INSERT INTO Publishers (publisher_name, country, email) VALUES
('O''Reilly Media',    'USA',            'support@oreilly.com'),
('Pearson Education',  'United Kingdom', 'info@pearson.com'),
('McGraw-Hill',        'USA',            'academic@mheducation.com'),
('Dar El Shorouk',     'Egypt',          'info@shorouk.com'),
('Penguin Random House','United Kingdom','hello@penguinrandomhouse.co.uk'),
('MIT Press',          'USA',            'mitpress@mit.edu');

-- 4. Books
INSERT INTO Books (title, price, quantity, rating, author_id, category_id, publisher_id) VALUES
('Clean Code',                                  45.00, 7, 4.85, 1, 1, 2),
('Database System Concepts',                    78.50, 5, 4.70, 3, 1, 3),
('Designing Data-Intensive Applications',       62.00, 4, 4.95, 8, 1, 1),
('Cairo Trilogy: Palace Walk',                  24.00, 6, 4.80, 2, 2, 4),
('Murder on the Orient Express',                18.50, 8, 4.65, 4, 3, 5),
('Sapiens: A Brief History of Humankind',       32.00, 5, 4.60, 5, 4, 5),
('Modern Operating Systems',                    85.00, 3, 4.55, 6, 1, 2),
('The Days (Al-Ayyam)',                         16.00, 9, 4.75, 7, 6, 4),
('Clean Architecture',                          48.00, 4, 4.72, 1, 1, 2),
('And Then There Were None',                    19.00, 2, 4.82, 4, 3, 5),
('Children of Gebelawi',                        22.50, 1, 4.50, 2, 2, 4),
('Computer Networks',                           74.00, 6, 4.45, 6, 1, 2);

-- 5. Members
INSERT INTO Members (member_name, phone, address, join_date) VALUES
('Omar Salah',      '01012345678', 'Nasr City, Cairo',          '2025-09-10'),
('Sara Ahmed',      '01123456789', 'Maadi, Cairo',              '2025-10-02'),
('Youssef Mahmoud', '01234567890', 'Dokki, Giza',               '2025-11-15'),
('Nourhan Khaled',  '01098765432', 'Heliopolis, Cairo',         '2026-01-08'),
('Karim Hassan',    '01554321987', 'Smouha, Alexandria',        '2026-02-19'),
('Mariam Tarek',    '01187654321', 'New Cairo, 5th Settlement', '2026-03-04'),
('Ali Mostafa',     '01066778899', 'Zamalek, Cairo',            '2026-04-12');

-- 6. Librarians
INSERT INTO Librarians (librarian_name, shift_time, salary) VALUES
('Heba Ibrahim',     'Morning (08:00 - 16:00)', 8500.00),
('Tarek Mansour',    'Evening (14:00 - 22:00)', 9200.00),
('Salma El-Sayed',   'Morning (08:00 - 16:00)', 7800.00),
('Khaled Nabil',     'Weekend (10:00 - 18:00)', 6500.00);

-- 7. Borrowing Transactions
-- Returned transactions (historical)
INSERT INTO Borrowing (borrowing_date, return_date, member_id, book_id, librarian_id) VALUES
('2026-10-01', '2026-10-14', 1, 1, 1),
('2026-10-05', '2026-10-18', 2, 4, 2),
('2026-10-12', '2026-10-25', 3, 5, 1),
('2026-10-20', '2026-11-02', 4, 6, 3);

-- Active (currently borrowed, return_date IS NULL -> triggers auto-decrement stock!)
INSERT INTO Borrowing (borrowing_date, return_date, member_id, book_id, librarian_id) VALUES
('2026-11-18', NULL, 1, 2, 1),
('2026-11-21', NULL, 5, 3, 2),
('2026-11-24', NULL, 6, 11, 3),
('2026-11-26', NULL, 7, 9, 2);

-- 8. Reservations
INSERT INTO Reservations (reservation_date, status, book_id, member_id) VALUES
('2026-11-25', 'Pending',   11, 2),
('2026-11-26', 'Confirmed',  3, 4),
('2026-11-27', 'Pending',   10, 3),
('2026-11-20', 'Completed',  1, 5),
('2026-11-22', 'Cancelled',  7, 6);

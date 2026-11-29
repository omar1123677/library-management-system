-- ============================================================================
-- Library Management System — Demonstration SQL Queries
-- Covers: SELECT, JOIN, WHERE/LIKE, ORDER BY, GROUP BY, HAVING, UPDATE, DELETE
-- ============================================================================

-- 1. List all books with their Author, Category, and Publisher (Multi-Table JOIN)
SELECT
    b.book_id,
    b.title,
    a.author_name,
    c.category_name,
    p.publisher_name,
    b.price,
    b.quantity,
    b.rating
FROM Books b
JOIN Authors    a ON b.author_id    = a.author_id
JOIN Categories c ON b.category_id  = c.category_id
JOIN Publishers p ON b.publisher_id = p.publisher_id
ORDER BY b.rating DESC;

-- 2. Search books by keyword in title or author name (LIKE Search)
SELECT b.book_id, b.title, a.author_name, b.price, b.quantity
FROM Books b
JOIN Authors a ON b.author_id = a.author_id
WHERE b.title LIKE '%Clean%' OR a.author_name LIKE '%Martin%';

-- 3. Count books and calculate average price & rating per category (GROUP BY + Aggregates)
SELECT
    c.category_name,
    COUNT(b.book_id)            AS total_books,
    SUM(b.quantity)             AS total_copies,
    ROUND(AVG(b.price), 2)      AS avg_price,
    ROUND(AVG(b.rating), 2)     AS avg_rating
FROM Categories c
LEFT JOIN Books b ON c.category_id = b.category_id
GROUP BY c.category_id, c.category_name
ORDER BY total_books DESC;

-- 4. Currently Active (Unreturned) Borrowings with Member, Book, and Librarian
SELECT
    br.borrowing_id,
    m.member_name,
    b.title AS book_title,
    l.librarian_name,
    br.borrowing_date
FROM Borrowing  br
JOIN Members    m ON br.member_id    = m.member_id
JOIN Books      b ON br.book_id      = b.book_id
JOIN Librarians l ON br.librarian_id = l.librarian_id
WHERE br.return_date IS NULL
ORDER BY br.borrowing_date ASC;

-- 5. Active Reservations Report
SELECT
    r.reservation_id,
    m.member_name,
    m.phone,
    b.title AS book_title,
    b.quantity AS copies_available,
    r.reservation_date,
    r.status
FROM Reservations r
JOIN Members m ON r.member_id = m.member_id
JOIN Books   b ON r.book_id   = b.book_id
WHERE r.status IN ('Pending', 'Confirmed')
ORDER BY r.reservation_date DESC;

-- 6. Top Active Librarians (Number of Borrowing Transactions Managed)
SELECT
    l.librarian_id,
    l.librarian_name,
    l.shift_time,
    COUNT(br.borrowing_id) AS managed_borrowings
FROM Librarians l
LEFT JOIN Borrowing br ON l.librarian_id = br.librarian_id
GROUP BY l.librarian_id, l.librarian_name, l.shift_time
ORDER BY managed_borrowings DESC;

-- 7. Low-Stock or Out-of-Stock Books Alert
SELECT book_id, title, quantity, rating
FROM Books
WHERE quantity <= 2
ORDER BY quantity ASC, title ASC;

-- 8. UPDATE Example: Mark a borrowed book as returned (trigger auto-increments quantity)
-- UPDATE Borrowing SET return_date = DATE('now') WHERE borrowing_id = 5;

-- 9. UPDATE Example: Update a book's price and rating
-- UPDATE Books SET price = 49.99, rating = 4.90 WHERE book_id = 1;

-- 10. DELETE Example: Cancel & remove a cancelled reservation
-- DELETE FROM Reservations WHERE status = 'Cancelled';

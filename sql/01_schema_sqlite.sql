-- ============================================================================
-- Library Management System — Relational Database Schema (SQLite)
-- Matches the ER Diagram & Relational Schema 1-to-1 (8 Tables)
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ----------------------------------------------------------------------------
-- 1. Authors
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Authors (
    author_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    author_name  VARCHAR(100) NOT NULL,
    email        VARCHAR(100) UNIQUE,
    country      VARCHAR(50)  NOT NULL
);

-- ----------------------------------------------------------------------------
-- 2. Categories
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Categories (
    category_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    category_name  VARCHAR(100) NOT NULL UNIQUE,
    description    VARCHAR(255)
);

-- ----------------------------------------------------------------------------
-- 3. Publishers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Publishers (
    publisher_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    publisher_name  VARCHAR(100) NOT NULL,
    country         VARCHAR(50)  NOT NULL,
    email           VARCHAR(100) UNIQUE
);

-- ----------------------------------------------------------------------------
-- 4. Books
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Books (
    book_id       INTEGER PRIMARY KEY AUTOINCREMENT,
    title         VARCHAR(150)  NOT NULL,
    price         DECIMAL(10,2) NOT NULL CHECK (price >= 0),
    quantity      INTEGER       NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    rating        DECIMAL(3,2)  DEFAULT 0.00 CHECK (rating >= 0.00 AND rating <= 5.00),
    author_id     INTEGER       NOT NULL,
    category_id   INTEGER       NOT NULL,
    publisher_id  INTEGER       NOT NULL,
    FOREIGN KEY (author_id)    REFERENCES Authors(author_id)       ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (category_id)  REFERENCES Categories(category_id)  ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (publisher_id) REFERENCES Publishers(publisher_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- ----------------------------------------------------------------------------
-- 5. Members
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Members (
    member_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    member_name  VARCHAR(100) NOT NULL,
    phone        VARCHAR(20)  NOT NULL,
    address      VARCHAR(255),
    join_date    DATE         NOT NULL DEFAULT (DATE('now'))
);

-- ----------------------------------------------------------------------------
-- 6. Librarians
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Librarians (
    librarian_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    librarian_name  VARCHAR(100)  NOT NULL,
    shift_time      VARCHAR(50)   NOT NULL,
    salary          DECIMAL(10,2) NOT NULL CHECK (salary >= 0)
);

-- ----------------------------------------------------------------------------
-- 7. Borrowing
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Borrowing (
    borrowing_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    borrowing_date  DATE    NOT NULL DEFAULT (DATE('now')),
    return_date     DATE    CHECK (return_date IS NULL OR return_date >= borrowing_date),
    member_id       INTEGER NOT NULL,
    book_id         INTEGER NOT NULL,
    librarian_id    INTEGER NOT NULL,
    FOREIGN KEY (member_id)    REFERENCES Members(member_id)       ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (book_id)      REFERENCES Books(book_id)           ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (librarian_id) REFERENCES Librarians(librarian_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- ----------------------------------------------------------------------------
-- 8. Reservations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Reservations (
    reservation_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    reservation_date  DATE        NOT NULL DEFAULT (DATE('now')),
    status            VARCHAR(50) NOT NULL DEFAULT 'Pending'
                      CHECK (status IN ('Pending', 'Confirmed', 'Completed', 'Cancelled')),
    book_id           INTEGER     NOT NULL,
    member_id         INTEGER     NOT NULL,
    FOREIGN KEY (book_id)   REFERENCES Books(book_id)     ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (member_id) REFERENCES Members(member_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- ============================================================================
-- Indexes for fast searching & sorting
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_books_title        ON Books(title);
CREATE INDEX IF NOT EXISTS idx_books_author       ON Books(author_id);
CREATE INDEX IF NOT EXISTS idx_books_category     ON Books(category_id);
CREATE INDEX IF NOT EXISTS idx_books_publisher    ON Books(publisher_id);
CREATE INDEX IF NOT EXISTS idx_borrowing_member   ON Borrowing(member_id);
CREATE INDEX IF NOT EXISTS idx_borrowing_book     ON Borrowing(book_id);
CREATE INDEX IF NOT EXISTS idx_borrowing_librarian ON Borrowing(librarian_id);
CREATE INDEX IF NOT EXISTS idx_reservations_book  ON Reservations(book_id);
CREATE INDEX IF NOT EXISTS idx_reservations_member ON Reservations(member_id);

-- ============================================================================
-- Views for reporting & joined queries
-- ============================================================================
CREATE VIEW IF NOT EXISTS vw_books_full AS
SELECT
    b.book_id,
    b.title,
    b.price,
    b.quantity,
    b.rating,
    b.author_id,
    a.author_name,
    b.category_id,
    c.category_name,
    b.publisher_id,
    p.publisher_name
FROM Books b
JOIN Authors    a ON b.author_id    = a.author_id
JOIN Categories c ON b.category_id  = c.category_id
JOIN Publishers p ON b.publisher_id = p.publisher_id;

CREATE VIEW IF NOT EXISTS vw_borrowing_details AS
SELECT
    br.borrowing_id,
    br.borrowing_date,
    br.return_date,
    CASE WHEN br.return_date IS NULL THEN 'Active' ELSE 'Returned' END AS borrow_status,
    br.member_id,
    m.member_name,
    br.book_id,
    b.title AS book_title,
    br.librarian_id,
    l.librarian_name
FROM Borrowing  br
JOIN Members    m ON br.member_id    = m.member_id
JOIN Books      b ON br.book_id      = b.book_id
JOIN Librarians l ON br.librarian_id = l.librarian_id;

CREATE VIEW IF NOT EXISTS vw_reservation_details AS
SELECT
    r.reservation_id,
    r.reservation_date,
    r.status,
    r.book_id,
    b.title AS book_title,
    b.quantity AS book_quantity,
    r.member_id,
    m.member_name,
    m.phone AS member_phone
FROM Reservations r
JOIN Books   b ON r.book_id   = b.book_id
JOIN Members m ON r.member_id = m.member_id;

-- ============================================================================
-- Triggers: Automatic Book Stock Integrity on Borrowing & Return
-- ============================================================================

-- Prevent borrowing a book when available quantity is 0
CREATE TRIGGER IF NOT EXISTS trg_borrowing_check_stock
BEFORE INSERT ON Borrowing
FOR EACH ROW
WHEN NEW.return_date IS NULL
BEGIN
    SELECT CASE
        WHEN (SELECT quantity FROM Books WHERE book_id = NEW.book_id) <= 0
        THEN RAISE(ABORT, 'Cannot borrow book: no copies currently available (quantity = 0).')
    END;
END;

-- Decrement book quantity automatically when an active borrowing is inserted
CREATE TRIGGER IF NOT EXISTS trg_borrowing_decrement_stock
AFTER INSERT ON Borrowing
FOR EACH ROW
WHEN NEW.return_date IS NULL
BEGIN
    UPDATE Books
    SET quantity = quantity - 1
    WHERE book_id = NEW.book_id;
END;

-- Increment book quantity automatically when a borrowed book is returned
CREATE TRIGGER IF NOT EXISTS trg_borrowing_increment_stock_on_return
AFTER UPDATE OF return_date ON Borrowing
FOR EACH ROW
WHEN OLD.return_date IS NULL AND NEW.return_date IS NOT NULL
BEGIN
    UPDATE Books
    SET quantity = quantity + 1
    WHERE book_id = NEW.book_id;
END;

-- Restore book quantity if an unreturned borrowing record is deleted
CREATE TRIGGER IF NOT EXISTS trg_borrowing_restore_stock_on_delete
AFTER DELETE ON Borrowing
FOR EACH ROW
WHEN OLD.return_date IS NULL
BEGIN
    UPDATE Books
    SET quantity = quantity + 1
    WHERE book_id = OLD.book_id;
END;

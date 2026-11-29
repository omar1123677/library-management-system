-- ============================================================================
-- Library Management System — SQL Server (T-SQL / SSMS) Version
-- Bonus Deliverable matching the exact ER Diagram & Relational Schema
-- ============================================================================

CREATE DATABASE LibraryManagementDB;
GO

USE LibraryManagementDB;
GO

CREATE TABLE Authors (
    author_id    INT IDENTITY(1,1) PRIMARY KEY,
    author_name  VARCHAR(100) NOT NULL,
    email        VARCHAR(100) UNIQUE,
    country      VARCHAR(50)  NOT NULL
);

CREATE TABLE Categories (
    category_id    INT IDENTITY(1,1) PRIMARY KEY,
    category_name  VARCHAR(100) NOT NULL UNIQUE,
    description    VARCHAR(255)
);

CREATE TABLE Publishers (
    publisher_id    INT IDENTITY(1,1) PRIMARY KEY,
    publisher_name  VARCHAR(100) NOT NULL,
    country         VARCHAR(50)  NOT NULL,
    email           VARCHAR(100) UNIQUE
);

CREATE TABLE Books (
    book_id       INT IDENTITY(1,1) PRIMARY KEY,
    title         VARCHAR(150)  NOT NULL,
    price         DECIMAL(10,2) NOT NULL CHECK (price >= 0),
    quantity      INT           NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    rating        DECIMAL(3,2)  DEFAULT 0.00 CHECK (rating BETWEEN 0.00 AND 5.00),
    author_id     INT           NOT NULL,
    category_id   INT           NOT NULL,
    publisher_id  INT           NOT NULL,
    CONSTRAINT FK_Books_Authors    FOREIGN KEY (author_id)    REFERENCES Authors(author_id),
    CONSTRAINT FK_Books_Categories FOREIGN KEY (category_id)  REFERENCES Categories(category_id),
    CONSTRAINT FK_Books_Publishers FOREIGN KEY (publisher_id) REFERENCES Publishers(publisher_id)
);

CREATE TABLE Members (
    member_id    INT IDENTITY(1,1) PRIMARY KEY,
    member_name  VARCHAR(100) NOT NULL,
    phone        VARCHAR(20)  NOT NULL,
    address      VARCHAR(255),
    join_date    DATE         NOT NULL DEFAULT CAST(GETDATE() AS DATE)
);

CREATE TABLE Librarians (
    librarian_id    INT IDENTITY(1,1) PRIMARY KEY,
    librarian_name  VARCHAR(100)  NOT NULL,
    shift_time      VARCHAR(50)   NOT NULL,
    salary          DECIMAL(10,2) NOT NULL CHECK (salary >= 0)
);

CREATE TABLE Borrowing (
    borrowing_id    INT IDENTITY(1,1) PRIMARY KEY,
    borrowing_date  DATE NOT NULL DEFAULT CAST(GETDATE() AS DATE),
    return_date     DATE NULL,
    member_id       INT  NOT NULL,
    book_id         INT  NOT NULL,
    librarian_id    INT  NOT NULL,
    CONSTRAINT CK_Borrowing_Dates     CHECK (return_date IS NULL OR return_date >= borrowing_date),
    CONSTRAINT FK_Borrowing_Members   FOREIGN KEY (member_id)    REFERENCES Members(member_id),
    CONSTRAINT FK_Borrowing_Books     FOREIGN KEY (book_id)      REFERENCES Books(book_id),
    CONSTRAINT FK_Borrowing_Librarian FOREIGN KEY (librarian_id) REFERENCES Librarians(librarian_id)
);

CREATE TABLE Reservations (
    reservation_id    INT IDENTITY(1,1) PRIMARY KEY,
    reservation_date  DATE        NOT NULL DEFAULT CAST(GETDATE() AS DATE),
    status            VARCHAR(50) NOT NULL DEFAULT 'Pending'
                      CONSTRAINT CK_Reservations_Status CHECK (status IN ('Pending', 'Confirmed', 'Completed', 'Cancelled')),
    book_id           INT         NOT NULL,
    member_id         INT         NOT NULL,
    CONSTRAINT FK_Reservations_Books   FOREIGN KEY (book_id)   REFERENCES Books(book_id),
    CONSTRAINT FK_Reservations_Members FOREIGN KEY (member_id) REFERENCES Members(member_id)
);
GO

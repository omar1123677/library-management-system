# Library Management System — Project Notes & Design Review

## 1. Project Scenario
A medium-sized library wants to develop a relational database system to manage its daily operations efficiently.

The library stores information about **books**, **authors**, **publishers**, **categories**, **members**, **librarians**, **borrowing transactions**, and **reservations**.

- Each book is written by **one** author, while an author can write **many** books (`1 : N`).
- Each book belongs to **one** category, while a category can contain **many** books (`1 : N`).
- Each book is published by **one** publisher, while a publisher can publish **many** books (`1 : N`).
- Members can borrow books from the library, and each borrowing process is managed by a librarian (`1 : N`).
- Members can reserve books through the system (`1 : N`).

### Functional Requirements
1. Store details about books (`title`, `price`, `category`, `quantity`, `rating`).
2. Store information about authors (`author_name`, `country`, `email`).
3. Store information about publishers (`publisher_name`, `country`, `email`).
4. Store information about book categories (`category_name`, `description`).
5. Register library members (`member_name`, `phone`, `address`, `join_date`).
6. Manage librarians (`librarian_name`, `shift_time`, `salary`).
7. Track borrowing transactions (`borrowing_date`, `return_date`, linked to member, book, and librarian).
8. Allow members to reserve books (`reservation_date`, `status`, linked to member and book).
9. Support searching, updating, sorting, and deleting records across all entities.

---

## 2. Review & Refinements Applied to ER Diagram & Schema

### ER Diagram (`docs/er_diagram.png`)
- Modeled using **Chen Notation** with all 8 entities and their Primary Keys underlined.
- Added explicit **`1`** and **`N`** cardinality labels next to every arrow on all 8 relationships for maximum clarity.
- `Borrowing` and `Reservations` are modeled as strong entities with surrogate keys (`borrowing_id`, `reservation_id`), enabling the same member to borrow or reserve the same book multiple times over different dates.

### Relational Schema (`docs/schema_diagram.png`)
- **Fixed**: Removed the accidental self-referencing relationship line on the right side of the `Reservations` table between `book_id` and `member_id`.
- Added consistent `PK` and `FK` badges on all primary and foreign key columns across all 8 tables.
- Clean Crow's Foot (`1 : N`) notation matching `sql/01_schema_sqlite.sql` and `sql/schema_sqlserver.sql` 1-to-1.

---

## 3. Technical Architecture (100% Local & Offline)
- **Database Engine**: SQLite (`database/library.db`) with `PRAGMA foreign_keys = ON`, `CHECK` constraints, `UNIQUE` constraints, Views, Indexes, and automatic stock-management Triggers.
- **SQL Deliverables**:
  - `sql/01_schema_sqlite.sql` — DDL + Views + Triggers (powers the live local app)
  - `sql/02_seed_data.sql` — Realistic sample dataset for all 8 tables
  - `sql/03_queries_demo.sql` — Academic SQL queries (`JOIN`, `GROUP BY`, `ORDER BY`, `LIKE`, `UPDATE`, `DELETE`, Subqueries)
  - `sql/schema_sqlserver.sql` — Bonus T-SQL / SQL Server equivalent schema
- **Web App GUI**: FastAPI (`app.py`) + Self-contained modern HTML/CSS/JS (`static/`) with **zero external CDN dependencies** so the project works completely offline during presentation.

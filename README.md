# Library Management System (Database & Web GUI Project)

A complete **100% local & offline** Relational Database + Modern Web Application for managing a medium-sized library's daily operations.

## Project Structure
```
Library Management System/
├── app.py                     # FastAPI local backend + SQLite auto-setup + REST API
├── start_library.bat          # Double-click launcher (starts server & opens browser)
├── database/
│   └── library.db             # Local SQLite database (auto-created from SQL scripts)
├── docs/
│   ├── er_diagram.png         # Updated ER Diagram (Chen notation + 1:N labels)
│   ├── schema_diagram.png     # Corrected Relational Schema (Crow's Foot)
│   ├── schema.dbml            # Clean dbdiagram.io source code
│   └── project_notes.md       # Scenario, review & architecture notes
├── sql/
│   ├── 01_schema_sqlite.sql   # DDL: 8 Tables, PK/FK, CHECK, Views, Indexes & Triggers
│   ├── 02_seed_data.sql       # Realistic sample data for all 8 tables
│   ├── 03_queries_demo.sql    # Academic SQL demo queries (JOIN, GROUP BY, LIKE, etc.)
│   └── schema_sqlserver.sql   # Bonus SQL Server (T-SQL) script
└── static/
    ├── index.html             # Modern offline Single-Page Web App
    ├── styles.css             # Self-contained styling (zero external CDN needed)
    └── app.js                 # Full CRUD, Search, Sort, Borrow/Return & SQL Runner
```

## How to Run (Zero Internet Required)
1. Double-click **`start_library.bat`** (or run `python app.py` in terminal).
2. Open your browser at **http://127.0.0.1:8000**.

## Key Features
- **Full CRUD (Create, Read, Update, Delete)** for all 8 tables: Books, Authors, Categories, Publishers, Members, Librarians, Borrowing, and Reservations.
- **Live Search, Filtering & Sorting** across every table.
- **Automatic Stock Management via SQL Triggers**: Borrowing a book automatically decrements `Books.quantity` (and blocks borrowing if out of stock); returning a book automatically restores `Books.quantity`.
- **Built-in SQL Query Console**: Run preset academic SQL queries or write custom `SELECT` queries live during your presentation.
- **Built-in ER & Schema Diagrams Viewer**: Showcase your ER Diagram and Relational Schema right inside the application.

import os
import sqlite3
import time
from datetime import date
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
DB_DIR = BASE_DIR / "database"
DB_PATH = DB_DIR / "library.db"
SQL_DIR = BASE_DIR / "sql"
STATIC_DIR = BASE_DIR / "static"
DOCS_DIR = BASE_DIR / "docs"

app = FastAPI(
    title="Library Management System API",
    description="100% Local & Offline Relational Database Web Application",
    version="1.0.0",
)


# ============================================================================
# Database Helpers & Initialization
# ============================================================================
def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(force_reset: bool = False) -> None:
    DB_DIR.mkdir(parents=True, exist_ok=True)
    if force_reset and DB_PATH.exists():
        DB_PATH.unlink()

    fresh_db = not DB_PATH.exists()
    conn = get_conn()
    try:
        schema_sql = (SQL_DIR / "01_schema_sqlite.sql").read_text(encoding="utf-8")
        conn.executescript(schema_sql)

        if fresh_db:
            seed_sql = (SQL_DIR / "02_seed_data.sql").read_text(encoding="utf-8")
            conn.executescript(seed_sql)
        conn.commit()
    finally:
        conn.close()


def handle_sqlite_error(exc: sqlite3.Error) -> HTTPException:
    msg = str(exc)
    if "FOREIGN KEY constraint failed" in msg:
        return HTTPException(
            status_code=400,
            detail="Operation blocked by Foreign Key integrity: either the referenced ID does not exist, or this record is still referenced by another table (e.g., Books, Borrowing, or Reservations).",
        )
    if "UNIQUE constraint failed" in msg:
        field = msg.split("UNIQUE constraint failed:")[-1].strip()
        return HTTPException(
            status_code=400,
            detail=f"Duplicate value error: '{field}' must be unique.",
        )
    if "CHECK constraint failed" in msg:
        return HTTPException(
            status_code=400,
            detail=f"Validation error ({msg}). Please check numeric ranges, status values, or dates.",
        )
    return HTTPException(status_code=400, detail=msg)


def safe_sort(sort_by: Optional[str], sort_dir: Optional[str], allowed: dict, default_col: str) -> str:
    col = allowed.get(sort_by or "", default_col)
    direction = "DESC" if (sort_dir or "").upper() == "DESC" else "ASC"
    return f"{col} {direction}"


# Initialize database on startup
init_db(force_reset=False)


# ============================================================================
# Pydantic Models
# ============================================================================
class AuthorIn(BaseModel):
    author_name: str = Field(..., min_length=1, max_length=100)
    email: Optional[str] = Field(None, max_length=100)
    country: str = Field(..., min_length=1, max_length=50)


class CategoryIn(BaseModel):
    category_name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=255)


class PublisherIn(BaseModel):
    publisher_name: str = Field(..., min_length=1, max_length=100)
    country: str = Field(..., min_length=1, max_length=50)
    email: Optional[str] = Field(None, max_length=100)


class BookIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=150)
    price: float = Field(..., ge=0)
    quantity: int = Field(..., ge=0)
    rating: float = Field(0.0, ge=0.0, le=5.0)
    author_id: int
    category_id: int
    publisher_id: int


class MemberIn(BaseModel):
    member_name: str = Field(..., min_length=1, max_length=100)
    phone: str = Field(..., min_length=3, max_length=20)
    address: Optional[str] = Field(None, max_length=255)
    join_date: Optional[str] = None


class LibrarianIn(BaseModel):
    librarian_name: str = Field(..., min_length=1, max_length=100)
    shift_time: str = Field(..., min_length=1, max_length=50)
    salary: float = Field(..., ge=0)


class BorrowingIn(BaseModel):
    borrowing_date: Optional[str] = None
    return_date: Optional[str] = None
    member_id: int
    book_id: int
    librarian_id: int


class ReservationIn(BaseModel):
    reservation_date: Optional[str] = None
    status: str = Field("Pending")
    book_id: int
    member_id: int


class ReservationStatusIn(BaseModel):
    status: str = Field(..., min_length=1)


class ConvertReservationIn(BaseModel):
    librarian_id: int
    borrowing_date: Optional[str] = None


class SqlQueryIn(BaseModel):
    query: str = Field(..., min_length=1)


# ============================================================================
# Dashboard & Analytics
# ============================================================================
@app.get("/api/dashboard")
def get_dashboard():
    conn = get_conn()
    try:
        stats = {
            "total_books": conn.execute("SELECT COUNT(*) FROM Books").fetchone()[0],
            "total_copies": conn.execute("SELECT COALESCE(SUM(quantity), 0) FROM Books").fetchone()[0],
            "total_authors": conn.execute("SELECT COUNT(*) FROM Authors").fetchone()[0],
            "total_categories": conn.execute("SELECT COUNT(*) FROM Categories").fetchone()[0],
            "total_publishers": conn.execute("SELECT COUNT(*) FROM Publishers").fetchone()[0],
            "total_members": conn.execute("SELECT COUNT(*) FROM Members").fetchone()[0],
            "total_librarians": conn.execute("SELECT COUNT(*) FROM Librarians").fetchone()[0],
            "active_borrowings": conn.execute("SELECT COUNT(*) FROM Borrowing WHERE return_date IS NULL").fetchone()[0],
            "returned_borrowings": conn.execute("SELECT COUNT(*) FROM Borrowing WHERE return_date IS NOT NULL").fetchone()[0],
            "pending_reservations": conn.execute(
                "SELECT COUNT(*) FROM Reservations WHERE status IN ('Pending', 'Confirmed')"
            ).fetchone()[0],
        }

        top_books = [
            dict(r)
            for r in conn.execute(
                "SELECT book_id, title, author_name, category_name, rating, quantity, price "
                "FROM vw_books_full ORDER BY rating DESC, title ASC LIMIT 5"
            ).fetchall()
        ]

        low_stock = [
            dict(r)
            for r in conn.execute(
                "SELECT book_id, title, author_name, quantity FROM vw_books_full "
                "WHERE quantity <= 2 ORDER BY quantity ASC, title ASC LIMIT 6"
            ).fetchall()
        ]

        active_borrowings = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM vw_borrowing_details WHERE return_date IS NULL "
                "ORDER BY borrowing_date DESC LIMIT 6"
            ).fetchall()
        ]

        category_breakdown = [
            dict(r)
            for r in conn.execute(
                """
                SELECT c.category_name,
                       COUNT(b.book_id) AS book_count,
                       COALESCE(SUM(b.quantity), 0) AS total_copies,
                       ROUND(COALESCE(AVG(b.rating), 0), 2) AS avg_rating
                FROM Categories c
                LEFT JOIN Books b ON c.category_id = b.category_id
                GROUP BY c.category_id, c.category_name
                ORDER BY book_count DESC, c.category_name ASC
                """
            ).fetchall()
        ]

        return {
            "stats": stats,
            "top_books": top_books,
            "low_stock": low_stock,
            "active_borrowings": active_borrowings,
            "category_breakdown": category_breakdown,
        }
    finally:
        conn.close()


# ============================================================================
# 1. Books CRUD + Search + Filter + Sort
# ============================================================================
@app.get("/api/books")
def list_books(
    search: Optional[str] = Query(None),
    category_id: Optional[int] = Query(None),
    author_id: Optional[int] = Query(None),
    publisher_id: Optional[int] = Query(None),
    sort_by: Optional[str] = Query("book_id"),
    sort_dir: Optional[str] = Query("ASC"),
):
    allowed = {
        "book_id": "book_id",
        "title": "title",
        "price": "price",
        "quantity": "quantity",
        "rating": "rating",
        "author_name": "author_name",
        "category_name": "category_name",
        "publisher_name": "publisher_name",
    }
    order = safe_sort(sort_by, sort_dir, allowed, "book_id")
    where = []
    params = []

    if search and search.strip():
        like = f"%{search.strip()}%"
        where.append("(title LIKE ? OR author_name LIKE ? OR category_name LIKE ? OR publisher_name LIKE ?)")
        params.extend([like, like, like, like])
    if category_id:
        where.append("category_id = ?")
        params.append(category_id)
    if author_id:
        where.append("author_id = ?")
        params.append(author_id)
    if publisher_id:
        where.append("publisher_id = ?")
        params.append(publisher_id)

    sql = "SELECT * FROM vw_books_full"
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += f" ORDER BY {order}"

    conn = get_conn()
    try:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


@app.post("/api/books", status_code=201)
def create_book(item: BookIn):
    conn = get_conn()
    try:
        cur = conn.execute(
            """
            INSERT INTO Books (title, price, quantity, rating, author_id, category_id, publisher_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (item.title.strip(), item.price, item.quantity, item.rating, item.author_id, item.category_id, item.publisher_id),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM vw_books_full WHERE book_id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.put("/api/books/{book_id}")
def update_book(book_id: int, item: BookIn):
    conn = get_conn()
    try:
        cur = conn.execute(
            """
            UPDATE Books
            SET title = ?, price = ?, quantity = ?, rating = ?, author_id = ?, category_id = ?, publisher_id = ?
            WHERE book_id = ?
            """,
            (item.title.strip(), item.price, item.quantity, item.rating, item.author_id, item.category_id, item.publisher_id, book_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Book not found.")
        conn.commit()
        row = conn.execute("SELECT * FROM vw_books_full WHERE book_id = ?", (book_id,)).fetchone()
        return dict(row)
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.delete("/api/books/{book_id}")
def delete_book(book_id: int):
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM Books WHERE book_id = ?", (book_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Book not found.")
        conn.commit()
        return {"deleted": True, "book_id": book_id}
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


# ============================================================================
# 2. Authors CRUD
# ============================================================================
@app.get("/api/authors")
def list_authors(
    search: Optional[str] = Query(None),
    sort_by: Optional[str] = Query("author_id"),
    sort_dir: Optional[str] = Query("ASC"),
):
    allowed = {
        "author_id": "a.author_id",
        "author_name": "a.author_name",
        "country": "a.country",
        "email": "a.email",
        "book_count": "book_count",
    }
    order = safe_sort(sort_by, sort_dir, allowed, "a.author_id")
    params = []
    where = ""
    if search and search.strip():
        like = f"%{search.strip()}%"
        where = "WHERE a.author_name LIKE ? OR a.country LIKE ? OR a.email LIKE ?"
        params = [like, like, like]

    sql = f"""
        SELECT a.*, COUNT(b.book_id) AS book_count
        FROM Authors a
        LEFT JOIN Books b ON a.author_id = b.author_id
        {where}
        GROUP BY a.author_id
        ORDER BY {order}
    """
    conn = get_conn()
    try:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


@app.post("/api/authors", status_code=201)
def create_author(item: AuthorIn):
    conn = get_conn()
    try:
        email = item.email.strip() if item.email and item.email.strip() else None
        cur = conn.execute(
            "INSERT INTO Authors (author_name, email, country) VALUES (?, ?, ?)",
            (item.author_name.strip(), email, item.country.strip()),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM Authors WHERE author_id = ?", (cur.lastrowid,)).fetchone())
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.put("/api/authors/{author_id}")
def update_author(author_id: int, item: AuthorIn):
    conn = get_conn()
    try:
        email = item.email.strip() if item.email and item.email.strip() else None
        cur = conn.execute(
            "UPDATE Authors SET author_name = ?, email = ?, country = ? WHERE author_id = ?",
            (item.author_name.strip(), email, item.country.strip(), author_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Author not found.")
        conn.commit()
        return dict(conn.execute("SELECT * FROM Authors WHERE author_id = ?", (author_id,)).fetchone())
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.delete("/api/authors/{author_id}")
def delete_author(author_id: int):
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM Authors WHERE author_id = ?", (author_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Author not found.")
        conn.commit()
        return {"deleted": True, "author_id": author_id}
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


# ============================================================================
# 3. Categories CRUD
# ============================================================================
@app.get("/api/categories")
def list_categories(
    search: Optional[str] = Query(None),
    sort_by: Optional[str] = Query("category_id"),
    sort_dir: Optional[str] = Query("ASC"),
):
    allowed = {
        "category_id": "c.category_id",
        "category_name": "c.category_name",
        "book_count": "book_count",
    }
    order = safe_sort(sort_by, sort_dir, allowed, "c.category_id")
    params = []
    where = ""
    if search and search.strip():
        like = f"%{search.strip()}%"
        where = "WHERE c.category_name LIKE ? OR c.description LIKE ?"
        params = [like, like]

    sql = f"""
        SELECT c.*, COUNT(b.book_id) AS book_count
        FROM Categories c
        LEFT JOIN Books b ON c.category_id = b.category_id
        {where}
        GROUP BY c.category_id
        ORDER BY {order}
    """
    conn = get_conn()
    try:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


@app.post("/api/categories", status_code=201)
def create_category(item: CategoryIn):
    conn = get_conn()
    try:
        desc = item.description.strip() if item.description and item.description.strip() else None
        cur = conn.execute(
            "INSERT INTO Categories (category_name, description) VALUES (?, ?)",
            (item.category_name.strip(), desc),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM Categories WHERE category_id = ?", (cur.lastrowid,)).fetchone())
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.put("/api/categories/{category_id}")
def update_category(category_id: int, item: CategoryIn):
    conn = get_conn()
    try:
        desc = item.description.strip() if item.description and item.description.strip() else None
        cur = conn.execute(
            "UPDATE Categories SET category_name = ?, description = ? WHERE category_id = ?",
            (item.category_name.strip(), desc, category_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Category not found.")
        conn.commit()
        return dict(conn.execute("SELECT * FROM Categories WHERE category_id = ?", (category_id,)).fetchone())
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.delete("/api/categories/{category_id}")
def delete_category(category_id: int):
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM Categories WHERE category_id = ?", (category_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Category not found.")
        conn.commit()
        return {"deleted": True, "category_id": category_id}
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


# ============================================================================
# 4. Publishers CRUD
# ============================================================================
@app.get("/api/publishers")
def list_publishers(
    search: Optional[str] = Query(None),
    sort_by: Optional[str] = Query("publisher_id"),
    sort_dir: Optional[str] = Query("ASC"),
):
    allowed = {
        "publisher_id": "p.publisher_id",
        "publisher_name": "p.publisher_name",
        "country": "p.country",
        "email": "p.email",
        "book_count": "book_count",
    }
    order = safe_sort(sort_by, sort_dir, allowed, "p.publisher_id")
    params = []
    where = ""
    if search and search.strip():
        like = f"%{search.strip()}%"
        where = "WHERE p.publisher_name LIKE ? OR p.country LIKE ? OR p.email LIKE ?"
        params = [like, like, like]

    sql = f"""
        SELECT p.*, COUNT(b.book_id) AS book_count
        FROM Publishers p
        LEFT JOIN Books b ON p.publisher_id = b.publisher_id
        {where}
        GROUP BY p.publisher_id
        ORDER BY {order}
    """
    conn = get_conn()
    try:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


@app.post("/api/publishers", status_code=201)
def create_publisher(item: PublisherIn):
    conn = get_conn()
    try:
        email = item.email.strip() if item.email and item.email.strip() else None
        cur = conn.execute(
            "INSERT INTO Publishers (publisher_name, country, email) VALUES (?, ?, ?)",
            (item.publisher_name.strip(), item.country.strip(), email),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM Publishers WHERE publisher_id = ?", (cur.lastrowid,)).fetchone())
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.put("/api/publishers/{publisher_id}")
def update_publisher(publisher_id: int, item: PublisherIn):
    conn = get_conn()
    try:
        email = item.email.strip() if item.email and item.email.strip() else None
        cur = conn.execute(
            "UPDATE Publishers SET publisher_name = ?, country = ?, email = ? WHERE publisher_id = ?",
            (item.publisher_name.strip(), item.country.strip(), email, publisher_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Publisher not found.")
        conn.commit()
        return dict(conn.execute("SELECT * FROM Publishers WHERE publisher_id = ?", (publisher_id,)).fetchone())
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.delete("/api/publishers/{publisher_id}")
def delete_publisher(publisher_id: int):
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM Publishers WHERE publisher_id = ?", (publisher_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Publisher not found.")
        conn.commit()
        return {"deleted": True, "publisher_id": publisher_id}
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


# ============================================================================
# 5. Members CRUD
# ============================================================================
@app.get("/api/members")
def list_members(
    search: Optional[str] = Query(None),
    sort_by: Optional[str] = Query("member_id"),
    sort_dir: Optional[str] = Query("ASC"),
):
    allowed = {
        "member_id": "m.member_id",
        "member_name": "m.member_name",
        "phone": "m.phone",
        "join_date": "m.join_date",
        "borrow_count": "borrow_count",
    }
    order = safe_sort(sort_by, sort_dir, allowed, "m.member_id")
    params = []
    where = ""
    if search and search.strip():
        like = f"%{search.strip()}%"
        where = "WHERE m.member_name LIKE ? OR m.phone LIKE ? OR m.address LIKE ?"
        params = [like, like, like]

    sql = f"""
        SELECT m.*, COUNT(br.borrowing_id) AS borrow_count
        FROM Members m
        LEFT JOIN Borrowing br ON m.member_id = br.member_id
        {where}
        GROUP BY m.member_id
        ORDER BY {order}
    """
    conn = get_conn()
    try:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


@app.post("/api/members", status_code=201)
def create_member(item: MemberIn):
    conn = get_conn()
    try:
        join_date = item.join_date.strip() if item.join_date and item.join_date.strip() else date.today().isoformat()
        addr = item.address.strip() if item.address and item.address.strip() else None
        cur = conn.execute(
            "INSERT INTO Members (member_name, phone, address, join_date) VALUES (?, ?, ?, ?)",
            (item.member_name.strip(), item.phone.strip(), addr, join_date),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM Members WHERE member_id = ?", (cur.lastrowid,)).fetchone())
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.put("/api/members/{member_id}")
def update_member(member_id: int, item: MemberIn):
    conn = get_conn()
    try:
        join_date = item.join_date.strip() if item.join_date and item.join_date.strip() else date.today().isoformat()
        addr = item.address.strip() if item.address and item.address.strip() else None
        cur = conn.execute(
            "UPDATE Members SET member_name = ?, phone = ?, address = ?, join_date = ? WHERE member_id = ?",
            (item.member_name.strip(), item.phone.strip(), addr, join_date, member_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Member not found.")
        conn.commit()
        return dict(conn.execute("SELECT * FROM Members WHERE member_id = ?", (member_id,)).fetchone())
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.delete("/api/members/{member_id}")
def delete_member(member_id: int):
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM Members WHERE member_id = ?", (member_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Member not found.")
        conn.commit()
        return {"deleted": True, "member_id": member_id}
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


# ============================================================================
# 6. Librarians CRUD
# ============================================================================
@app.get("/api/librarians")
def list_librarians(
    search: Optional[str] = Query(None),
    sort_by: Optional[str] = Query("librarian_id"),
    sort_dir: Optional[str] = Query("ASC"),
):
    allowed = {
        "librarian_id": "l.librarian_id",
        "librarian_name": "l.librarian_name",
        "shift_time": "l.shift_time",
        "salary": "l.salary",
        "managed_count": "managed_count",
    }
    order = safe_sort(sort_by, sort_dir, allowed, "l.librarian_id")
    params = []
    where = ""
    if search and search.strip():
        like = f"%{search.strip()}%"
        where = "WHERE l.librarian_name LIKE ? OR l.shift_time LIKE ?"
        params = [like, like]

    sql = f"""
        SELECT l.*, COUNT(br.borrowing_id) AS managed_count
        FROM Librarians l
        LEFT JOIN Borrowing br ON l.librarian_id = br.librarian_id
        {where}
        GROUP BY l.librarian_id
        ORDER BY {order}
    """
    conn = get_conn()
    try:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


@app.post("/api/librarians", status_code=201)
def create_librarian(item: LibrarianIn):
    conn = get_conn()
    try:
        cur = conn.execute(
            "INSERT INTO Librarians (librarian_name, shift_time, salary) VALUES (?, ?, ?)",
            (item.librarian_name.strip(), item.shift_time.strip(), item.salary),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM Librarians WHERE librarian_id = ?", (cur.lastrowid,)).fetchone())
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.put("/api/librarians/{librarian_id}")
def update_librarian(librarian_id: int, item: LibrarianIn):
    conn = get_conn()
    try:
        cur = conn.execute(
            "UPDATE Librarians SET librarian_name = ?, shift_time = ?, salary = ? WHERE librarian_id = ?",
            (item.librarian_name.strip(), item.shift_time.strip(), item.salary, librarian_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Librarian not found.")
        conn.commit()
        return dict(conn.execute("SELECT * FROM Librarians WHERE librarian_id = ?", (librarian_id,)).fetchone())
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.delete("/api/librarians/{librarian_id}")
def delete_librarian(librarian_id: int):
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM Librarians WHERE librarian_id = ?", (librarian_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Librarian not found.")
        conn.commit()
        return {"deleted": True, "librarian_id": librarian_id}
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


# ============================================================================
# 7. Borrowing Transactions CRUD + One-Click Return
# ============================================================================
@app.get("/api/borrowings")
def list_borrowings(
    search: Optional[str] = Query(None),
    status: Optional[str] = Query("all"),
    sort_by: Optional[str] = Query("borrowing_id"),
    sort_dir: Optional[str] = Query("DESC"),
):
    allowed = {
        "borrowing_id": "borrowing_id",
        "borrowing_date": "borrowing_date",
        "return_date": "return_date",
        "member_name": "member_name",
        "book_title": "book_title",
        "librarian_name": "librarian_name",
        "borrow_status": "borrow_status",
    }
    order = safe_sort(sort_by, sort_dir, allowed, "borrowing_id")
    where = []
    params = []

    if search and search.strip():
        like = f"%{search.strip()}%"
        where.append("(member_name LIKE ? OR book_title LIKE ? OR librarian_name LIKE ?)")
        params.extend([like, like, like])
    if status == "active":
        where.append("return_date IS NULL")
    elif status == "returned":
        where.append("return_date IS NOT NULL")

    sql = "SELECT * FROM vw_borrowing_details"
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += f" ORDER BY {order}"

    conn = get_conn()
    try:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


@app.post("/api/borrowings", status_code=201)
def create_borrowing(item: BorrowingIn):
    conn = get_conn()
    try:
        bdate = item.borrowing_date.strip() if item.borrowing_date and item.borrowing_date.strip() else date.today().isoformat()
        rdate = item.return_date.strip() if item.return_date and item.return_date.strip() else None
        cur = conn.execute(
            """
            INSERT INTO Borrowing (borrowing_date, return_date, member_id, book_id, librarian_id)
            VALUES (?, ?, ?, ?, ?)
            """,
            (bdate, rdate, item.member_id, item.book_id, item.librarian_id),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM vw_borrowing_details WHERE borrowing_id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.put("/api/borrowings/{borrowing_id}")
def update_borrowing(borrowing_id: int, item: BorrowingIn):
    conn = get_conn()
    try:
        bdate = item.borrowing_date.strip() if item.borrowing_date and item.borrowing_date.strip() else date.today().isoformat()
        rdate = item.return_date.strip() if item.return_date and item.return_date.strip() else None
        cur = conn.execute(
            """
            UPDATE Borrowing
            SET borrowing_date = ?, return_date = ?, member_id = ?, book_id = ?, librarian_id = ?
            WHERE borrowing_id = ?
            """,
            (bdate, rdate, item.member_id, item.book_id, item.librarian_id, borrowing_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Borrowing record not found.")
        conn.commit()
        row = conn.execute("SELECT * FROM vw_borrowing_details WHERE borrowing_id = ?", (borrowing_id,)).fetchone()
        return dict(row)
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.post("/api/borrowings/{borrowing_id}/return")
def return_borrowed_book(borrowing_id: int):
    conn = get_conn()
    try:
        existing = conn.execute("SELECT borrowing_date, return_date FROM Borrowing WHERE borrowing_id = ?", (borrowing_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Borrowing record not found.")
        if existing["return_date"] is not None:
            raise HTTPException(status_code=400, detail="This book has already been returned.")

        today_str = date.today().isoformat()
        ret_date = max(today_str, existing["borrowing_date"])
        conn.execute(
            "UPDATE Borrowing SET return_date = ? WHERE borrowing_id = ?",
            (ret_date, borrowing_id),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM vw_borrowing_details WHERE borrowing_id = ?", (borrowing_id,)).fetchone()
        return dict(row)
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.delete("/api/borrowings/{borrowing_id}")
def delete_borrowing(borrowing_id: int):
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM Borrowing WHERE borrowing_id = ?", (borrowing_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Borrowing record not found.")
        conn.commit()
        return {"deleted": True, "borrowing_id": borrowing_id}
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


# ============================================================================
# 8. Reservations CRUD
# ============================================================================
@app.get("/api/reservations")
def list_reservations(
    search: Optional[str] = Query(None),
    status: Optional[str] = Query("all"),
    sort_by: Optional[str] = Query("reservation_id"),
    sort_dir: Optional[str] = Query("DESC"),
):
    allowed = {
        "reservation_id": "reservation_id",
        "reservation_date": "reservation_date",
        "status": "status",
        "book_title": "book_title",
        "member_name": "member_name",
    }
    order = safe_sort(sort_by, sort_dir, allowed, "reservation_id")
    where = []
    params = []

    if search and search.strip():
        like = f"%{search.strip()}%"
        where.append("(book_title LIKE ? OR member_name LIKE ? OR status LIKE ?)")
        params.extend([like, like, like])
    if status and status != "all":
        where.append("status = ?")
        params.append(status)

    sql = "SELECT * FROM vw_reservation_details"
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += f" ORDER BY {order}"

    conn = get_conn()
    try:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


@app.post("/api/reservations", status_code=201)
def create_reservation(item: ReservationIn):
    conn = get_conn()
    try:
        rdate = item.reservation_date.strip() if item.reservation_date and item.reservation_date.strip() else date.today().isoformat()
        cur = conn.execute(
            """
            INSERT INTO Reservations (reservation_date, status, book_id, member_id)
            VALUES (?, ?, ?, ?)
            """,
            (rdate, item.status.strip(), item.book_id, item.member_id),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM vw_reservation_details WHERE reservation_id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.put("/api/reservations/{reservation_id}")
def update_reservation(reservation_id: int, item: ReservationIn):
    conn = get_conn()
    try:
        rdate = item.reservation_date.strip() if item.reservation_date and item.reservation_date.strip() else date.today().isoformat()
        cur = conn.execute(
            """
            UPDATE Reservations
            SET reservation_date = ?, status = ?, book_id = ?, member_id = ?
            WHERE reservation_id = ?
            """,
            (rdate, item.status.strip(), item.book_id, item.member_id, reservation_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Reservation not found.")
        conn.commit()
        row = conn.execute("SELECT * FROM vw_reservation_details WHERE reservation_id = ?", (reservation_id,)).fetchone()
        return dict(row)
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.patch("/api/reservations/{reservation_id}/status")
def update_reservation_status(reservation_id: int, item: ReservationStatusIn):
    conn = get_conn()
    try:
        cur = conn.execute(
            "UPDATE Reservations SET status = ? WHERE reservation_id = ?",
            (item.status.strip(), reservation_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Reservation not found.")
        conn.commit()
        row = conn.execute(
            "SELECT * FROM vw_reservation_details WHERE reservation_id = ?",
            (reservation_id,),
        ).fetchone()
        return dict(row)
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.post("/api/reservations/{reservation_id}/convert-to-borrow")
def convert_reservation_to_borrow(reservation_id: int, item: ConvertReservationIn):
    conn = get_conn()
    try:
        res = conn.execute(
            "SELECT * FROM Reservations WHERE reservation_id = ?",
            (reservation_id,),
        ).fetchone()
        if not res:
            raise HTTPException(status_code=404, detail="Reservation not found.")
        if res["status"] not in ("Pending", "Confirmed"):
            raise HTTPException(
                status_code=400,
                detail=f"Cannot convert a reservation with status '{res['status']}'.",
            )

        bdate = (
            item.borrowing_date.strip()
            if item.borrowing_date and item.borrowing_date.strip()
            else date.today().isoformat()
        )

        # Atomic transaction: insert borrowing (runs stock trigger) + mark reservation Completed
        cur = conn.execute(
            """
            INSERT INTO Borrowing (borrowing_date, return_date, member_id, book_id, librarian_id)
            VALUES (?, NULL, ?, ?, ?)
            """,
            (bdate, res["member_id"], res["book_id"], item.librarian_id),
        )
        conn.execute(
            "UPDATE Reservations SET status = 'Completed' WHERE reservation_id = ?",
            (reservation_id,),
        )
        conn.commit()

        borrowing_row = conn.execute(
            "SELECT * FROM vw_borrowing_details WHERE borrowing_id = ?",
            (cur.lastrowid,),
        ).fetchone()
        reservation_row = conn.execute(
            "SELECT * FROM vw_reservation_details WHERE reservation_id = ?",
            (reservation_id,),
        ).fetchone()
        return {
            "borrowing": dict(borrowing_row),
            "reservation": dict(reservation_row),
        }
    except sqlite3.Error as exc:
        conn.rollback()
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


@app.delete("/api/reservations/{reservation_id}")
def delete_reservation(reservation_id: int):
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM Reservations WHERE reservation_id = ?", (reservation_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Reservation not found.")
        conn.commit()
        return {"deleted": True, "reservation_id": reservation_id}
    except sqlite3.Error as exc:
        raise handle_sqlite_error(exc)
    finally:
        conn.close()


# ============================================================================
# Live SQL Console & SQL File Viewer (for Academic Demo)
# ============================================================================
@app.post("/api/sql/run")
def run_sql_query(payload: SqlQueryIn):
    sql = payload.query.strip()
    # Strip leading comments to inspect statement type
    cleaned = "\n".join(line for line in sql.splitlines() if not line.strip().startswith("--")).strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Please enter a SQL query.")

    first_token = cleaned.split()[0].upper()
    if first_token not in {"SELECT", "WITH", "PRAGMA", "EXPLAIN"}:
        raise HTTPException(
            status_code=400,
            detail="The Live SQL Console runs read-only queries (SELECT, WITH, PRAGMA, EXPLAIN). Use the management tabs for INSERT, UPDATE, and DELETE operations.",
        )

    conn = get_conn()
    try:
        t0 = time.perf_counter()
        cur = conn.execute(cleaned)
        rows = cur.fetchall()
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        columns = [desc[0] for desc in cur.description] if cur.description else []
        data = [list(r) for r in rows]
        return {
            "columns": columns,
            "rows": data,
            "row_count": len(data),
            "elapsed_ms": elapsed_ms,
        }
    except sqlite3.Error as exc:
        raise HTTPException(status_code=400, detail=f"SQL Error: {exc}")
    finally:
        conn.close()


@app.get("/api/sql/files")
def get_sql_files():
    files = {}
    for fname in ["01_schema_sqlite.sql", "02_seed_data.sql", "03_queries_demo.sql", "schema_sqlserver.sql"]:
        fpath = SQL_DIR / fname
        if fpath.exists():
            files[fname] = fpath.read_text(encoding="utf-8")
    return files


@app.post("/api/database/reset")
def reset_database():
    init_db(force_reset=True)
    return {"reset": True, "message": "Database reset to initial sample data successfully."}


# ============================================================================
# Static Files & Root Web App
# ============================================================================
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.mount("/docs-files", StaticFiles(directory=str(DOCS_DIR)), name="docs-files")


@app.get("/")
def serve_index():
    return FileResponse(STATIC_DIR / "index.html")


if __name__ == "__main__":
    import uvicorn

    print("\n============================================================")
    print("  Library Management System — Local Offline Web App")
    print("  Open in browser: http://127.0.0.1:8000")
    print("============================================================\n")
    uvicorn.run(app, host="127.0.0.1", port=8000)

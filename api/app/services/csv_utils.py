"""CSV parsing (utf-8-sig + Khmer NFC), UTF-8 BOM encoding, templates & formula escaping."""

from __future__ import annotations

from collections.abc import Iterable, Sequence
import csv
import io
from typing import Any
import unicodedata

UTF8_BOM: bytes = b"\xef\xbb\xbf"
MAX_CSV_UPLOAD_BYTES: int = 10 * 1024 * 1024  # 10 MB

FORMULA_PREFIXES: tuple[str, ...] = ("=", "+", "-", "@", "\t", "\r")
LEADING_SPACE_FORMULA_PREFIXES: tuple[str, ...] = ("=", "+", "-", "@")

STUDENTS_COLUMNS: tuple[str, ...] = (
    "student_code",
    "full_name_kh",
    "full_name_en",
    "gender",
    "date_of_birth",
    "phone",
    "student_type",
    "monastic_title_kh",
    "monastic_title_en",
    "pagoda_name_kh",
    "pagoda_name_en",
    "pagoda_province",
    "address_kh",
    "address_en",
    "emergency_contact_name",
    "emergency_contact_phone",
    "major_code",
    "degree_level",
    "generation",
    "study_shift",
    "foundation_year_status",
    "enrollment_status",
    "admission_date",
)

COURSES_COLUMNS: tuple[str, ...] = (
    "course_code",
    "major_code",
    "title_kh",
    "title_en",
    "credits",
    "is_active",
)

ENROLLMENTS_COLUMNS: tuple[str, ...] = (
    "student_code",
    "academic_year",
    "term_number",
    "course_code",
    "section_code",
)

IMPORT_TEMPLATE_SPECS: dict[str, tuple[str, tuple[str, ...], list[list[str]]]] = {
    "STUDENTS": (
        "sbu-students-template.csv",
        STUDENTS_COLUMNS,
        [
            [
                "SBU-2026-0101",
                "ភិក្ខុ ចន្ទ្រា ធម្ម",
                "Bhikkhu Chantra Thamma",
                "MALE",
                "2003-04-12",
                "012-345-678",
                "MONK_NOVICE",
                "ព្រះភិក្ខុ",
                "Bhikkhu",
                "វត្តឧណ្ណាលោម",
                "Wat Ounalom",
                "Phnom Penh",
                "",
                "",
                "",
                "",
                "PALI",
                "BACHELOR",
                "21",
                "MORNING",
                "IN_PROGRESS",
                "ACTIVE",
                "2026-10-01",
            ],
            [
                "SBU-2026-0102",
                "សុខ ស្រីពៅ",
                "Sok Sreypov",
                "FEMALE",
                "2005-08-20",
                "015-987-654",
                "LAY",
                "",
                "",
                "",
                "",
                "",
                "សង្កាត់ផ្សារកណ្តាល ខណ្ឌដូនពេញ រាជធានីភ្នំពេញ",
                "Sangkat Phsar Kandal, Khan Daun Penh, Phnom Penh",
                "Sok Dara",
                "012-555-019",
                "IT",
                "BACHELOR",
                "21",
                "AFTERNOON",
                "IN_PROGRESS",
                "ACTIVE",
                "2026-10-01",
            ],
        ],
    ),
    "COURSES": (
        "sbu-courses-template.csv",
        COURSES_COLUMNS,
        [
            [
                "PALI-201",
                "PALI",
                "វេយ្យាករណ៍ភាសាបាលីកម្រិតមធ្យម",
                "Intermediate Pali Grammar",
                "3.0",
                "true",
            ],
            [
                "IT-201",
                "IT",
                "មូលដ្ឋានគ្រឹះមូលដ្ឋានទិន្នន័យ",
                "Database Fundamentals",
                "3.0",
                "true",
            ],
        ],
    ),
    "ENROLLMENTS": (
        "sbu-enrollments-template.csv",
        ENROLLMENTS_COLUMNS,
        [
            [
                "SBU-2025-0001",
                "2025-2026",
                "2",
                "IT-101",
                "SEC-01",
            ],
        ],
    ),
}


class CsvParseError(Exception):
    """Error raised when CSV bytes fail decoding, size, or header validation."""

    def __init__(self, code: str, message: str, status_code: int = 422) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def normalize_text(value: str) -> str:
    """Trim whitespace and normalize Unicode to NFC for consistent Khmer storage."""
    return unicodedata.normalize("NFC", value.strip())


def decode_csv_bytes(
    raw_bytes: bytes,
    *,
    max_bytes: int = MAX_CSV_UPLOAD_BYTES,
) -> tuple[list[str], list[tuple[int, dict[str, str]]]]:
    """Decode UTF-8 / UTF-8-BOM CSV bytes into normalized headers and (row_num, dict) rows."""
    if not raw_bytes:
        raise CsvParseError("empty_file", "Uploaded CSV file is empty.", 422)
    if len(raw_bytes) > max_bytes:
        raise CsvParseError(
            "file_too_large",
            f"Uploaded CSV exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
            413,
        )

    try:
        decoded = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise CsvParseError(
            "invalid_encoding",
            "CSV file must be UTF-8 (or Excel UTF-8 with BOM) encoded.",
            422,
        ) from exc

    reader = csv.reader(io.StringIO(decoded, newline=""))

    headers: list[str] | None = None
    rows: list[tuple[int, dict[str, str]]] = []

    for line_number, raw_row in enumerate(reader, start=1):
        normalized_cells = [normalize_text(cell) for cell in raw_row]

        # Skip completely empty rows (including Excel trailing blank rows)
        if not normalized_cells or all(cell == "" for cell in normalized_cells):
            continue

        if headers is None:
            # Strip trailing empty header cells from stray Excel trailing commas
            while normalized_cells and normalized_cells[-1] == "":
                normalized_cells.pop()
            if not normalized_cells:
                continue

            cleaned_headers = [h.lower() for h in normalized_cells]
            if any(h == "" for h in cleaned_headers):
                raise CsvParseError(
                    "blank_header",
                    "CSV header row contains an empty column name.",
                    422,
                )
            if len(cleaned_headers) != len(set(cleaned_headers)):
                raise CsvParseError(
                    "duplicate_headers",
                    "CSV header row contains duplicate column names.",
                    422,
                )
            headers = cleaned_headers
            continue

        row_dict: dict[str, str] = {}
        for idx, col_name in enumerate(headers):
            row_dict[col_name] = (
                normalized_cells[idx] if idx < len(normalized_cells) else ""
            )
        rows.append((line_number, row_dict))

    if headers is None:
        raise CsvParseError("empty_file", "CSV file does not contain a header row.", 422)

    return headers, rows


def escape_csv_cell(value: Any) -> str:
    """Escape formula-injection prefixes (=, +, -, @, tab, CR) for Excel safety."""
    if value is None:
        return ""
    text = unicodedata.normalize("NFC", str(value))
    if not text:
        return ""
    if text.startswith(FORMULA_PREFIXES) or text.lstrip(" ").startswith(
        LEADING_SPACE_FORMULA_PREFIXES
    ):
        return f"'{text}"
    return text


def encode_utf8_bom_csv(
    headers: Sequence[str],
    rows: Iterable[Sequence[Any]],
) -> bytes:
    """Serialize headers and rows into RFC 4180 UTF-8 CSV prefixed with UTF-8 BOM."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\r\n")
    writer.writerow([escape_csv_cell(h) for h in headers])
    for row in rows:
        writer.writerow([escape_csv_cell(cell) for cell in row])
    return UTF8_BOM + buffer.getvalue().encode("utf-8")


def build_import_template(import_type: str) -> tuple[str, bytes]:
    """Return (filename, utf8_bom_csv_bytes) for STUDENTS, COURSES, or ENROLLMENTS."""
    normalized = import_type.strip().upper()
    spec = IMPORT_TEMPLATE_SPECS.get(normalized)
    if spec is None:
        raise CsvParseError(
            "invalid_import_type",
            "Import type must be one of STUDENTS, COURSES, or ENROLLMENTS.",
            404,
        )
    filename, headers, sample_rows = spec
    return filename, encode_utf8_bom_csv(headers, sample_rows)

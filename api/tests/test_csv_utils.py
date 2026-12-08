"""Unit tests for M4-T2 CSV decoding, Khmer NFC sanitization, BOM templates & formula escaping."""

from __future__ import annotations

import unicodedata

import pytest


def test_decode_excel_utf8_bom_khmer_nfc_and_blank_rows() -> None:
    from app.services.csv_utils import UTF8_BOM, decode_csv_bytes

    # Compose a Khmer + Latin accented NFD string to verify NFD -> NFC normalization
    nfd_name = unicodedata.normalize("NFD", "Preah Sīhanouk Rāja ភិក្ខុ សុវណ្ណ")
    nfc_expected = unicodedata.normalize("NFC", nfd_name)

    csv_text = (
        "  Student_Code , Full_Name_KH , Full_Name_EN \r\n"
        f" SBU-2026-001 ,  {nfd_name}  ,  Bhikkhu Sovann \r\n"
        " , , \r\n"
        "SBU-2026-002,សុខ ម៉ាលី,Sok Maly\r\n"
        "\r\n"
    )
    raw = UTF8_BOM + csv_text.encode("utf-8")

    headers, rows = decode_csv_bytes(raw)
    assert headers == ["student_code", "full_name_kh", "full_name_en"]
    assert len(rows) == 2

    # Line 2 is the first data row, line 3 was blank (skipped), line 4 is the second data row
    row2_num, row2 = rows[0]
    assert row2_num == 2
    assert row2["student_code"] == "SBU-2026-001"
    assert row2["full_name_kh"] == nfc_expected
    assert unicodedata.is_normalized("NFC", row2["full_name_kh"])
    assert row2["full_name_en"] == "Bhikkhu Sovann"

    row4_num, row4 = rows[1]
    assert row4_num == 4
    assert row4["full_name_kh"] == "សុខ ម៉ាលី"


def test_decode_csv_bytes_error_conditions() -> None:
    from app.services.csv_utils import CsvParseError, decode_csv_bytes

    # Empty file -> 422
    with pytest.raises(CsvParseError) as exc_empty:
        decode_csv_bytes(b"")
    assert exc_empty.value.status_code == 422

    # Oversized file -> 413
    with pytest.raises(CsvParseError) as exc_large:
        decode_csv_bytes(b"a,b\n1,2\n", max_bytes=4)
    assert exc_large.value.status_code == 413

    # Invalid UTF-8 bytes -> 422
    with pytest.raises(CsvParseError) as exc_enc:
        decode_csv_bytes(b"\xff\xfe\x80\x81")
    assert exc_enc.value.status_code == 422
    assert exc_enc.value.code == "invalid_encoding"

    # Duplicate header columns -> 422
    with pytest.raises(CsvParseError) as exc_dup:
        decode_csv_bytes(b"code,Code\nA,B\n")
    assert exc_dup.value.status_code == 422
    assert exc_dup.value.code == "duplicate_headers"


def test_formula_injection_escaping_and_utf8_bom_csv_encoding() -> None:
    from app.services.csv_utils import (
        UTF8_BOM,
        encode_utf8_bom_csv,
        escape_csv_cell,
    )

    # Dangerous prefixes neutralized with leading single quote
    assert escape_csv_cell("=SUM(A1:A5)") == "'=SUM(A1:A5)"
    assert escape_csv_cell("+cmd|' /C calc'!A0") == "'+cmd|' /C calc'!A0"
    assert escape_csv_cell("-2+3") == "'-2+3"
    assert escape_csv_cell("@HYPERLINK") == "'@HYPERLINK"
    assert escape_csv_cell("\t=1+1") == "'\t=1+1"
    assert escape_csv_cell("\r=1+1") == "'\r=1+1"
    assert escape_csv_cell("  =1+1") == "'  =1+1"

    # Safe values untouched
    assert escape_csv_cell("ព្រះភិក្ខុ សុវណ្ណ") == "ព្រះភិក្ខុ សុវណ្ណ"
    assert escape_csv_cell("SBU-2026-0001") == "SBU-2026-0001"
    assert escape_csv_cell(42) == "42"
    assert escape_csv_cell(None) == ""

    encoded = encode_utf8_bom_csv(
        ["student_code", "note"],
        [
            ["SBU-2026-0001", "=1+1"],
            ["SBU-2026-0002", "វត្តឧណ្ណាលោម"],
        ],
    )
    assert encoded.startswith(UTF8_BOM)
    decoded_text = encoded.decode("utf-8-sig")
    assert "'=1+1" in decoded_text
    assert "វត្តឧណ្ណាលោម" in decoded_text


def test_import_templates_have_bom_canonical_headers_and_bilingual_samples() -> None:
    from app.services.csv_utils import (
        COURSES_COLUMNS,
        ENROLLMENTS_COLUMNS,
        STUDENTS_COLUMNS,
        UTF8_BOM,
        CsvParseError,
        build_import_template,
        decode_csv_bytes,
    )

    expected = {
        "STUDENTS": ("sbu-students-template.csv", list(STUDENTS_COLUMNS)),
        "COURSES": ("sbu-courses-template.csv", list(COURSES_COLUMNS)),
        "ENROLLMENTS": ("sbu-enrollments-template.csv", list(ENROLLMENTS_COLUMNS)),
    }

    for import_type, (expected_filename, expected_cols) in expected.items():
        filename, content = build_import_template(import_type.lower())
        assert filename == expected_filename
        assert content.startswith(UTF8_BOM)

        headers, rows = decode_csv_bytes(content)
        assert headers == expected_cols
        assert len(rows) >= 1

    # Students template includes both MONK_NOVICE and LAY bilingual examples
    _, stu_bytes = build_import_template("STUDENTS")
    _, stu_rows = decode_csv_bytes(stu_bytes)
    student_types = {row["student_type"] for _, row in stu_rows}
    assert {"MONK_NOVICE", "LAY"} == student_types

    with pytest.raises(CsvParseError):
        build_import_template("UNKNOWN_TYPE")

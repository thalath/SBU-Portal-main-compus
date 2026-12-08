#!/usr/bin/env python3
"""End-to-end SBU Phnom Penh Excel UTF-8 BOM CSV migration dry-run & commit verifier.

Generates anonymized bilingual Khmer/English CSV batches for Courses, Students
(both MONK_NOVICE and LAY profiles), and Enrollments, each containing realistic
valid rows plus intentional error rows, then exercises the full live portal flow:
  1. Health check & Admin login
  2. Official UTF-8 BOM template verification
  3. Dry-run staging upload -> row-level error report CSV download
  4. ALL_OR_NOTHING guard verification (422 while errors exist)
  5. VALID_ONLY atomic bulk commit
  6. Post-commit Khmer student search & CSV_IMPORT_COMMITTED audit log verification

Uses Python 3 standard library only (zero third-party dependencies).
"""

from __future__ import annotations

import argparse
import csv
import http.cookiejar
import io
import json
import os
from pathlib import Path
import sys
import time
from typing import Any
import urllib.error
import urllib.parse
import urllib.request
import uuid

UTF8_BOM = b"\xef\xbb\xbf"
DEFAULT_BASE_URL = "http://localhost"
DEFAULT_ADMIN_EMAIL = "admin@sbu.edu.kh"
DEFAULT_ADMIN_PASSWORD = os.environ.get("SEED_DEFAULT_PASSWORD", "SbuPortal2026!")

COURSES_HEADERS = [
    "course_code",
    "major_code",
    "title_kh",
    "title_en",
    "credits",
    "is_active",
]

STUDENTS_HEADERS = [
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
]

ENROLLMENTS_HEADERS = [
    "student_code",
    "academic_year",
    "term_number",
    "course_code",
    "section_code",
]


def encode_excel_utf8_bom_csv(headers: list[str], rows: list[list[str]]) -> bytes:
    """Serialize headers and rows into an Excel-compatible UTF-8 BOM CSV."""
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(headers)
    writer.writerows(rows)
    return UTF8_BOM + buf.getvalue().encode("utf-8")


def build_migration_csvs(run_tag: str) -> tuple[bytes, bytes, bytes, list[str], str]:
    """Build anonymized Khmer/English Courses, Students, and Enrollments CSVs."""
    # 1. Courses: 4 valid across all 4 Phnom Penh faculties + 1 invalid major_code row
    course_rows = [
        [
            f"PHIL-{run_tag}1",
            "BPHIL",
            f"អភិធម្មវិភាគ ({run_tag})",
            f"Abhidhamma Analysis ({run_tag})",
            "3.0",
            "true",
        ],
        [
            f"KHL-{run_tag}1",
            "KHLIT",
            f"កំណាព្យខ្មែរបុរាណ ({run_tag})",
            f"Classical Khmer Poetry ({run_tag})",
            "3.0",
            "true",
        ],
        [
            f"IT-{run_tag}1",
            "IT",
            f"ប្រព័ន្ធមូលដ្ឋានទិន្នន័យ ({run_tag})",
            f"Database Systems ({run_tag})",
            "3.0",
            "true",
        ],
        [
            f"PALI-{run_tag}1",
            "PALI",
            f"សំស្រ្កឹតកម្រិតមូលដ្ឋាន ({run_tag})",
            f"Foundational Sanskrit ({run_tag})",
            "3.0",
            "true",
        ],
        # Intentional invalid row: unknown major_code
        [
            f"BAD-{run_tag}9",
            "UNKNOWN_MAJOR",
            "មុខវិជ្ជាមិនត្រឹមត្រូវ",
            "Invalid Major Course",
            "3.0",
            "true",
        ],
    ]

    # 2. Students: 3 MONK_NOVICE + 3 LAY valid rows + 2 intentional error rows
    valid_student_codes = [
        f"SBU-{run_tag}-001",
        f"SBU-{run_tag}-002",
        f"SBU-{run_tag}-003",
        f"SBU-{run_tag}-004",
        f"SBU-{run_tag}-005",
        f"SBU-{run_tag}-006",
    ]
    khmer_search_marker = f"ភិក្ខុ រតនបញ្ញា {run_tag}"

    student_rows = [
        # 3 MONK_NOVICE profiles
        [
            valid_student_codes[0],
            khmer_search_marker,
            f"Bhikkhu Ratanapanna {run_tag}",
            "MALE",
            "2002-05-14",
            "012-401-001",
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
            "BPHIL",
            "BACHELOR",
            "21",
            "MORNING",
            "COMPLETED",
            "ACTIVE",
            "2026-03-01",
        ],
        [
            valid_student_codes[1],
            f"សាមណេរ សុខុម ធម្ម {run_tag}",
            f"Samanera Sokhom Thamma {run_tag}",
            "MALE",
            "2005-09-10",
            "012-401-002",
            "MONK_NOVICE",
            "សាមណេរ",
            "Samanera",
            "វត្តលង្កា",
            "Wat Langka",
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
            "2026-03-01",
        ],
        [
            valid_student_codes[2],
            f"ព្រះភិក្ខុ វិមល សីល {run_tag}",
            f"Bhikkhu Vimol Sila {run_tag}",
            "MALE",
            "2001-11-22",
            "012-401-003",
            "MONK_NOVICE",
            "ព្រះភិក្ខុ",
            "Bhikkhu",
            "វត្តបទុមវតី",
            "Wat Botum",
            "Phnom Penh",
            "",
            "",
            "",
            "",
            "KHLIT",
            "MASTER",
            "21",
            "AFTERNOON",
            "EXEMPT",
            "ACTIVE",
            "2026-03-01",
        ],
        # 3 LAY student profiles
        [
            valid_student_codes[3],
            f"ចាន់ សោភា {run_tag}",
            f"Chan Sophea {run_tag}",
            "FEMALE",
            "2004-02-18",
            "015-401-004",
            "LAY",
            "",
            "",
            "",
            "",
            "",
            "សង្កាត់ជ័យជំនះ ខណ្ឌដូនពេញ រាជធានីភ្នំពេញ",
            "Sangkat Chey Chumneas, Khan Daun Penh, Phnom Penh",
            "Chan Dara",
            "012-900-004",
            "IT",
            "BACHELOR",
            "21",
            "AFTERNOON",
            "IN_PROGRESS",
            "ACTIVE",
            "2026-03-01",
        ],
        [
            valid_student_codes[4],
            f"កែវ វិបុល {run_tag}",
            f"Keo Vibol {run_tag}",
            "MALE",
            "2003-07-09",
            "015-401-005",
            "LAY",
            "",
            "",
            "",
            "",
            "",
            "សង្កាត់បឹងកេងកង ខណ្ឌបឹងកេងកង រាជធានីភ្នំពេញ",
            "Sangkat Boeung Keng Kang, Phnom Penh",
            "Keo Maly",
            "012-900-005",
            "IT",
            "BACHELOR",
            "21",
            "MORNING",
            "COMPLETED",
            "ACTIVE",
            "2026-03-01",
        ],
        [
            valid_student_codes[5],
            f"លី កញ្ញា {run_tag}",
            f"Ly Kanha {run_tag}",
            "FEMALE",
            "2004-12-03",
            "015-401-006",
            "LAY",
            "",
            "",
            "",
            "",
            "",
            "សង្កាត់ទួលទំពូង ខណ្ឌចំការមន រាជធានីភ្នំពេញ",
            "Sangkat Toul Tom Poung, Khan Chamkarmon, Phnom Penh",
            "Ly Piseth",
            "012-900-006",
            "KHLIT",
            "BACHELOR",
            "21",
            "AFTERNOON",
            "IN_PROGRESS",
            "ACTIVE",
            "2026-03-01",
        ],
        # Intentional invalid row 1: disallowed EVENING shift (SBU allows MORNING/AFTERNOON only)
        [
            f"SBU-{run_tag}-ERR1",
            "សុខ វេនយប់",
            "Sok Evening Shift",
            "MALE",
            "2004-01-01",
            "012-000-001",
            "LAY",
            "",
            "",
            "",
            "",
            "",
            "ភ្នំពេញ",
            "Phnom Penh",
            "Guardian",
            "012-000-002",
            "IT",
            "BACHELOR",
            "21",
            "EVENING",
            "IN_PROGRESS",
            "ACTIVE",
            "2026-03-01",
        ],
        # Intentional invalid row 2: unknown major_code
        [
            f"SBU-{run_tag}-ERR2",
            "ភិក្ខុ ជំនាញខុស",
            "Bhikkhu Bad Major",
            "MALE",
            "2003-01-01",
            "012-000-003",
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
            "NO_SUCH_MAJOR",
            "BACHELOR",
            "21",
            "MORNING",
            "IN_PROGRESS",
            "ACTIVE",
            "2026-03-01",
        ],
    ]

    # 3. Enrollments: enroll all 6 migration students into seeded active Term 2 IT-101 SEC-01
    #    + 1 intentional invalid row (unknown student_code)
    enrollment_rows = [
        [code, "2025-2026", "2", "IT-101", "SEC-01"] for code in valid_student_codes
    ] + [
        [f"SBU-{run_tag}-MISSING", "2025-2026", "2", "IT-101", "SEC-01"],
    ]

    return (
        encode_excel_utf8_bom_csv(COURSES_HEADERS, course_rows),
        encode_excel_utf8_bom_csv(STUDENTS_HEADERS, student_rows),
        encode_excel_utf8_bom_csv(ENROLLMENTS_HEADERS, enrollment_rows),
        valid_student_codes,
        khmer_search_marker,
    )


class _PortalHttpClient:
    """Minimal cookie-aware HTTP client built strictly on Python stdlib."""

    def __init__(self, base_url: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.jar)
        )

    def request(
        self,
        method: str,
        path: str,
        *,
        json_body: dict[str, Any] | None = None,
        body: bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, dict[str, str], bytes]:
        url = f"{self.base_url}{path}"
        req_headers = dict(headers or {})
        payload = body
        if json_body is not None:
            payload = json.dumps(json_body).encode("utf-8")
            req_headers.setdefault("Content-Type", "application/json")
            req_headers.setdefault("Accept", "application/json")
        req = urllib.request.Request(url, data=payload, headers=req_headers, method=method)
        try:
            with self.opener.open(req, timeout=30) as resp:
                return resp.status, dict(resp.headers.items()), resp.read()
        except urllib.error.HTTPError as exc:
            return exc.code, dict(exc.headers.items()), exc.read()

    def upload_csv(self, path: str, filename: str, csv_bytes: bytes) -> tuple[int, dict[str, Any]]:
        boundary = f"----SBUMigrationBoundary{uuid.uuid4().hex}"
        body = (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'
            f"Content-Type: text/csv; charset=utf-8\r\n\r\n"
        ).encode("utf-8") + csv_bytes + f"\r\n--{boundary}--\r\n".encode("utf-8")

        status, _headers, raw = self.request(
            "POST",
            path,
            body=body,
            headers={
                "Content-Type": f"multipart/form-data; boundary={boundary}",
                "Accept": "application/json",
            },
        )
        return status, json.loads(raw.decode("utf-8"))


def _verify_import_cycle(
    client: _PortalHttpClient,
    *,
    import_type: str,
    dry_run_path: str,
    filename: str,
    csv_bytes: bytes,
    expected_total: int,
    expected_valid: int,
    expected_errors: int,
    dry_run_only: bool,
) -> dict[str, Any]:
    started = time.perf_counter()
    status, payload = client.upload_csv(dry_run_path, filename, csv_bytes)
    if status != 201:
        raise RuntimeError(f"[{import_type}] Dry-run failed ({status}): {payload}")

    job = payload["job"]
    job_id = job["id"]
    if (
        job["total_rows"] != expected_total
        or job["valid_rows"] != expected_valid
        or job["error_rows"] != expected_errors
    ):
        raise RuntimeError(
            f"[{import_type}] Unexpected dry-run counts: got "
            f"total={job['total_rows']}, valid={job['valid_rows']}, errors={job['error_rows']} "
            f"(expected {expected_total}/{expected_valid}/{expected_errors})"
        )

    # Download bilingual error report CSV and verify UTF-8 BOM
    err_status, _err_hdrs, err_bytes = client.request(
        "GET",
        f"/api/v1/imports/{job_id}/errors.csv",
    )
    if err_status != 200 or not err_bytes.startswith(UTF8_BOM):
        raise RuntimeError(f"[{import_type}] Failed to download UTF-8 BOM errors.csv (status={err_status})")
    err_lines = [line for line in err_bytes.decode("utf-8-sig").splitlines() if line.strip()]
    if len(err_lines) < expected_errors + 1:
        raise RuntimeError(f"[{import_type}] Error CSV has too few rows: {len(err_lines)}")

    result: dict[str, Any] = {
        "import_type": import_type,
        "job_id": job_id,
        "total_rows": job["total_rows"],
        "valid_rows": job["valid_rows"],
        "error_rows": job["error_rows"],
        "error_csv_bytes": len(err_bytes),
        "committed": False,
    }

    if not dry_run_only:
        # 1. Confirm ALL_OR_NOTHING is rejected cleanly (409 validation_errors_present) while errors exist
        aon_status, _hdrs, aon_raw = client.request(
            "POST",
            f"/api/v1/imports/{job_id}/commit",
            json_body={"mode": "ALL_OR_NOTHING"},
        )
        aon_body = json.loads(aon_raw.decode("utf-8"))
        if aon_status != 409 or aon_body.get("error") != "validation_errors_present":
            raise RuntimeError(
                f"[{import_type}] Expected 409 validation_errors_present for ALL_OR_NOTHING with errors, "
                f"got {aon_status}: {aon_body}"
            )

        # 2. Commit valid rows via VALID_ONLY
        commit_status, _hdrs, commit_raw = client.request(
            "POST",
            f"/api/v1/imports/{job_id}/commit",
            json_body={"mode": "VALID_ONLY"},
        )
        commit_body = json.loads(commit_raw.decode("utf-8"))
        if commit_status != 200:
            raise RuntimeError(f"[{import_type}] VALID_ONLY commit failed ({commit_status}): {commit_body}")
        if (
            commit_body["inserted_count"] != expected_valid
            or commit_body["skipped_error_rows"] != expected_errors
        ):
            raise RuntimeError(f"[{import_type}] Unexpected commit summary: {commit_body}")
        result["committed"] = True
        result["inserted_count"] = commit_body["inserted_count"]
        result["skipped_error_rows"] = commit_body["skipped_error_rows"]

    result["elapsed_ms"] = round((time.perf_counter() - started) * 1000.0, 2)
    return result


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run anonymized SBU Phnom Penh Excel UTF-8 BOM CSV migration dry-run & commit."
    )
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL, help="Portal origin URL (default: http://localhost)")
    parser.add_argument("--admin-email", default=DEFAULT_ADMIN_EMAIL)
    parser.add_argument("--admin-password", default=DEFAULT_ADMIN_PASSWORD)
    parser.add_argument("--dry-run-only", action="store_true", help="Skip commit phase")
    parser.add_argument("--save-csv-dir", default="", help="Optional directory to save generated CSV files")
    args = parser.parse_args()

    run_tag = f"M{uuid.uuid4().hex[:4].upper()}"
    courses_csv, students_csv, enrollments_csv, valid_student_codes, khmer_marker = (
        build_migration_csvs(run_tag)
    )

    if args.save_csv_dir:
        out_dir = Path(args.save_csv_dir)
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / f"sbu-courses-{run_tag}.csv").write_bytes(courses_csv)
        (out_dir / f"sbu-students-{run_tag}.csv").write_bytes(students_csv)
        (out_dir / f"sbu-enrollments-{run_tag}.csv").write_bytes(enrollments_csv)

    client = _PortalHttpClient(args.base_url)

    # 1. Health verification
    h_status, _h_hdrs, h_raw = client.request("GET", "/api/v1/health")
    if h_status != 200:
        raise RuntimeError(f"Health check failed ({h_status}): {h_raw!r}")
    health = json.loads(h_raw.decode("utf-8"))
    if health.get("campus", {}).get("code") != "PP-MAIN":
        raise RuntimeError(f"Unexpected campus health payload: {health}")
    print(
        f"[migration] Health OK: {health['campus']['code']} "
        f"({health['campus']['name_kh']})"
    )

    # 2. Admin authentication
    l_status, _l_hdrs, l_raw = client.request(
        "POST",
        "/api/v1/auth/login",
        json_body={"email": args.admin_email, "password": args.admin_password},
    )
    if l_status != 200:
        raise RuntimeError(f"Admin login failed ({l_status}): {l_raw!r}")

    try:
        # 3. Verify all 3 official UTF-8 BOM CSV templates
        for t_type in ("courses", "students", "enrollments"):
            t_status, _t_hdrs, t_raw = client.request("GET", f"/api/v1/imports/templates/{t_type}")
            if t_status != 200 or not t_raw.startswith(UTF8_BOM):
                raise RuntimeError(f"Template {t_type} failed UTF-8 BOM check (status={t_status})")
        print("[migration] Verified UTF-8 BOM templates for courses, students, and enrollments.")

        # 4. Run full dry-run -> error CSV -> ALL_OR_NOTHING guard -> VALID_ONLY commit
        courses_res = _verify_import_cycle(
            client,
            import_type="COURSES",
            dry_run_path="/api/v1/imports/courses/dry-run",
            filename=f"sbu-courses-{run_tag}.csv",
            csv_bytes=courses_csv,
            expected_total=5,
            expected_valid=4,
            expected_errors=1,
            dry_run_only=args.dry_run_only,
        )
        print(f"[migration] COURSES:     {json.dumps(courses_res, ensure_ascii=False)}")

        students_res = _verify_import_cycle(
            client,
            import_type="STUDENTS",
            dry_run_path="/api/v1/imports/students/dry-run",
            filename=f"sbu-students-{run_tag}.csv",
            csv_bytes=students_csv,
            expected_total=8,
            expected_valid=6,
            expected_errors=2,
            dry_run_only=args.dry_run_only,
        )
        print(f"[migration] STUDENTS:    {json.dumps(students_res, ensure_ascii=False)}")

        enrollments_res = _verify_import_cycle(
            client,
            import_type="ENROLLMENTS",
            dry_run_path="/api/v1/imports/enrollments/dry-run",
            filename=f"sbu-enrollments-{run_tag}.csv",
            csv_bytes=enrollments_csv,
            expected_total=7,
            expected_valid=6,
            expected_errors=1,
            dry_run_only=args.dry_run_only,
        )
        print(f"[migration] ENROLLMENTS: {json.dumps(enrollments_res, ensure_ascii=False)}")

        # 5. Post-commit Khmer student search & immutable audit log check
        if not args.dry_run_only:
            q_param = urllib.parse.quote(khmer_marker)
            s_status, _s_hdrs, s_raw = client.request("GET", f"/api/v1/students?q={q_param}")
            if s_status != 200:
                raise RuntimeError(f"Post-commit Khmer student search failed ({s_status})")
            search_body = json.loads(s_raw.decode("utf-8"))
            found_codes = [item["student_code"] for item in search_body.get("items", [])]
            if valid_student_codes[0] not in found_codes:
                raise RuntimeError(
                    f"Committed Khmer Monk student {valid_student_codes[0]} not found via Khmer search: {found_codes}"
                )

            a_status, _a_hdrs, a_raw = client.request(
                "GET",
                "/api/v1/audit-logs?action=CSV_IMPORT_COMMITTED&page_size=10",
            )
            if a_status != 200:
                raise RuntimeError(f"Audit log check failed ({a_status})")
            audit_body = json.loads(a_raw.decode("utf-8"))
            if audit_body.get("total", 0) < 3:
                raise RuntimeError(f"Expected >=3 CSV_IMPORT_COMMITTED audit rows, got {audit_body.get('total')}")
            print(
                f"[migration] Verified post-commit Khmer search ({valid_student_codes[0]}) "
                f"and audit_logs (CSV_IMPORT_COMMITTED total={audit_body['total']})."
            )
    finally:
        client.request("POST", "/api/v1/auth/logout")

    print(f"[migration] SUCCESS: SBU Phnom Penh migration dry-run{' (dry-run only)' if args.dry_run_only else ' & commit'} verified (tag={run_tag}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

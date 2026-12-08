import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const messagesDir = path.resolve(__dirname, "..", "messages");
const enPath = path.join(messagesDir, "en.json");
const kmPath = path.join(messagesDir, "km.json");

const REQUIRED_PATHS = [
  "university",
  "nav",
  "health",
  "roles",
  "auth",
  "shell",
  "adminUsers",
  "academic",
  "instructorGrades",
  "adminGrades",
  "studentGrades",
  "adminAcademic",
  "adminSemesters",
  "adminSections",
  "adminStudents",
  "adminEnrollments",
  "sectionRoster",
  "studentProfile",
  "adminImports",
  "adminHolidays",
  "scheduleView",
  "csvExports",
  "adminAuditLogs",
  "overview.common",
  "overview.admin",
  "overview.instructor",
  "overview.student",
];

function flatten(obj, prefix = "", out = {}, errors = [], label = "") {
  for (const [k, v] of Object.entries(obj)) {
    const dotted = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      flatten(v, dotted, out, errors, label);
    } else if (typeof v === "string") {
      if (v.trim() === "") {
        errors.push(`Empty string value in ${label}: ${dotted}`);
      }
      out[dotted] = v;
    } else {
      errors.push(`Non-string leaf value in ${label}: ${dotted}`);
    }
  }
  return out;
}

function lookupPath(obj, dotted) {
  return dotted
    .split(".")
    .reduce(
      (acc, part) =>
        acc && typeof acc === "object" && part in acc ? acc[part] : undefined,
      obj,
    );
}

function extractPlaceholders(value) {
  const matches = value.match(/\{[a-zA-Z0-9_]+\}/g) || [];
  return [...new Set(matches)].sort();
}

const en = JSON.parse(fs.readFileSync(enPath, "utf8"));
const km = JSON.parse(fs.readFileSync(kmPath, "utf8"));

const errors = [];

for (const reqPath of REQUIRED_PATHS) {
  const enNode = lookupPath(en, reqPath);
  const kmNode = lookupPath(km, reqPath);
  if (!enNode || typeof enNode !== "object" || Array.isArray(enNode)) {
    errors.push(`Missing required namespace in en.json: ${reqPath}`);
  }
  if (!kmNode || typeof kmNode !== "object" || Array.isArray(kmNode)) {
    errors.push(`Missing required namespace in km.json: ${reqPath}`);
  }
}

const flatEn = flatten(en, "", {}, errors, "en.json");
const flatKm = flatten(km, "", {}, errors, "km.json");

const allKeys = [...new Set([...Object.keys(flatEn), ...Object.keys(flatKm)])].sort();

for (const key of allKeys) {
  if (!(key in flatEn)) {
    errors.push(`Missing key in en.json: ${key}`);
    continue;
  }
  if (!(key in flatKm)) {
    errors.push(`Missing key in km.json: ${key}`);
    continue;
  }
  const enPh = extractPlaceholders(flatEn[key]);
  const kmPh = extractPlaceholders(flatKm[key]);
  if (JSON.stringify(enPh) !== JSON.stringify(kmPh)) {
    errors.push(
      `Placeholder mismatch for "${key}": en=${JSON.stringify(enPh)} vs km=${JSON.stringify(kmPh)}`,
    );
  }
}

console.log(
  `i18n parity check: inspected ${allKeys.length} keys across messages/en.json and messages/km.json.`,
);

if (errors.length > 0) {
  console.error(`FAILED with ${errors.length} mismatch(es):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log("PASSED: 0 key or placeholder mismatches.");

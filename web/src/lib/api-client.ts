import type { components, paths } from "./api-types";

export type HealthResponse =
  paths["/api/v1/health"]["get"]["responses"][200]["content"]["application/json"];
export type HealthErrorResponse =
  paths["/api/v1/health"]["get"]["responses"][503]["content"]["application/json"];
export type CampusSummary = HealthResponse["campus"];

export type UserRole = components["schemas"]["UserRole"];
export type LocaleCode = components["schemas"]["LocaleCode"];
export type User = components["schemas"]["User"];
export type UserResponse = components["schemas"]["UserResponse"];
export type UserListResponse = components["schemas"]["UserListResponse"];
export type StatusOkResponse = components["schemas"]["StatusOkResponse"];
export type ErrorResponse = components["schemas"]["ErrorResponse"];
export type ValidationErrorResponse =
  components["schemas"]["ValidationErrorResponse"];
export type ApiErrorResponse = ErrorResponse | ValidationErrorResponse;

export type LoginRequest = components["schemas"]["LoginRequest"];
export type ChangePasswordRequest =
  components["schemas"]["ChangePasswordRequest"];
export type PreferencesUpdateRequest =
  components["schemas"]["PreferencesUpdateRequest"];
export type CreateUserRequest = components["schemas"]["CreateUserRequest"];
export type UpdateUserRequest = components["schemas"]["UpdateUserRequest"];

export type StudyShift = components["schemas"]["StudyShift"];
export type TeachingDay = components["schemas"]["TeachingDay"];
export type GradeStatus = components["schemas"]["GradeStatus"];
export type SemesterStatus = components["schemas"]["SemesterStatus"];
export type StudentType = components["schemas"]["StudentType"];
export type DegreeLevel = components["schemas"]["DegreeLevel"];
export type FoundationYearStatus =
  components["schemas"]["FoundationYearStatus"];
export type StudentEnrollmentStatus =
  components["schemas"]["StudentEnrollmentStatus"];
export type EnrollmentStatus = components["schemas"]["EnrollmentStatus"];
export type LetterGrade = components["schemas"]["LetterGrade"];

export type SectionCourseSummary =
  components["schemas"]["SectionCourseSummary"];
export type SectionSemesterSummary =
  components["schemas"]["SectionSemesterSummary"];
export type SectionInstructorSummary =
  components["schemas"]["SectionInstructorSummary"];
export type SectionSummary = components["schemas"]["SectionSummary"];
export type SectionListResponse = components["schemas"]["SectionListResponse"];
export type SectionRosterStudent =
  components["schemas"]["SectionRosterStudent"];
export type SectionRosterGrade = components["schemas"]["SectionRosterGrade"];
export type SectionRosterGradeItem =
  components["schemas"]["SectionRosterGradeItem"];
export type SectionGradeSheetResponse =
  components["schemas"]["SectionGradeSheetResponse"];

export type GradeEntryInput = components["schemas"]["GradeEntryInput"];
export type BulkDraftGradesRequest =
  components["schemas"]["BulkDraftGradesRequest"];
export type ReturnGradesRequest = components["schemas"]["ReturnGradesRequest"];
export type GradeOverrideRequest =
  components["schemas"]["GradeOverrideRequest"];
export type GradeDetail = components["schemas"]["GradeDetail"];
export type GradeResponse = components["schemas"]["GradeResponse"];

export type AcademicUnitSummary = components["schemas"]["AcademicUnitSummary"];
export type StudentSummaryProfile =
  components["schemas"]["StudentSummaryProfile"];
export type CourseGradeResult = components["schemas"]["CourseGradeResult"];
export type SemesterSummary = components["schemas"]["SemesterSummary"];
export type AcademicSummary = components["schemas"]["AcademicSummary"];
export type StudentAcademicSummaryResponse =
  components["schemas"]["StudentAcademicSummaryResponse"];

export type Gender = components["schemas"]["Gender"];
export type MutableEnrollmentStatus =
  components["schemas"]["MutableEnrollmentStatus"];

export type Faculty = components["schemas"]["Faculty"];
export type FacultyResponse = components["schemas"]["FacultyResponse"];
export type FacultyListResponse = components["schemas"]["FacultyListResponse"];
export type CreateFacultyRequest =
  components["schemas"]["CreateFacultyRequest"];
export type UpdateFacultyRequest =
  components["schemas"]["UpdateFacultyRequest"];

export type Major = components["schemas"]["Major"];
export type MajorResponse = components["schemas"]["MajorResponse"];
export type MajorListResponse = components["schemas"]["MajorListResponse"];
export type CreateMajorRequest = components["schemas"]["CreateMajorRequest"];
export type UpdateMajorRequest = components["schemas"]["UpdateMajorRequest"];

export type Course = components["schemas"]["Course"];
export type CourseResponse = components["schemas"]["CourseResponse"];
export type CourseListResponse = components["schemas"]["CourseListResponse"];
export type CreateCourseRequest = components["schemas"]["CreateCourseRequest"];
export type UpdateCourseRequest = components["schemas"]["UpdateCourseRequest"];

export type Semester = components["schemas"]["Semester"];
export type SemesterResponse = components["schemas"]["SemesterResponse"];
export type SemesterListResponse =
  components["schemas"]["SemesterListResponse"];
export type CreateSemesterRequest =
  components["schemas"]["CreateSemesterRequest"];
export type UpdateSemesterRequest =
  components["schemas"]["UpdateSemesterRequest"];

export type ManagedSection = components["schemas"]["ManagedSection"];
export type ManagedSectionResponse =
  components["schemas"]["ManagedSectionResponse"];
export type ManagedSectionListResponse =
  components["schemas"]["ManagedSectionListResponse"];
export type CreateSectionRequest =
  components["schemas"]["CreateSectionRequest"];
export type UpdateSectionRequest =
  components["schemas"]["UpdateSectionRequest"];

export type LinkedStudentUserSummary =
  components["schemas"]["LinkedStudentUserSummary"];
export type StudentProfile = components["schemas"]["StudentProfile"];
export type StudentProfileResponse =
  components["schemas"]["StudentProfileResponse"];
export type StudentListResponse = components["schemas"]["StudentListResponse"];
export type CreateStudentRequest =
  components["schemas"]["CreateStudentRequest"];
export type UpdateStudentRequest =
  components["schemas"]["UpdateStudentRequest"];

export type EnrollmentStudentSummary =
  components["schemas"]["EnrollmentStudentSummary"];
export type EnrollmentSemesterSummary =
  components["schemas"]["EnrollmentSemesterSummary"];
export type EnrollmentSectionSummary =
  components["schemas"]["EnrollmentSectionSummary"];
export type EnrollmentItem = components["schemas"]["EnrollmentItem"];
export type EnrollmentResponse = components["schemas"]["EnrollmentResponse"];
export type CreateEnrollmentResponse =
  components["schemas"]["CreateEnrollmentResponse"];
export type EnrollmentListResponse =
  components["schemas"]["EnrollmentListResponse"];
export type CreateEnrollmentRequest =
  components["schemas"]["CreateEnrollmentRequest"];
export type UpdateEnrollmentRequest =
  components["schemas"]["UpdateEnrollmentRequest"];
export type CapacityErrorResponse =
  components["schemas"]["CapacityErrorResponse"];

export type RosterSectionHeader = components["schemas"]["RosterSectionHeader"];
export type RosterStudentDetail = components["schemas"]["RosterStudentDetail"];
export type RosterEntry = components["schemas"]["RosterEntry"];
export type SectionRosterResponse =
  components["schemas"]["SectionRosterResponse"];

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T;
}

export interface ApiFetchOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  cookieHeader?: string;
}

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    return "";
  }
  const raw = (process.env.INTERNAL_API_URL ?? "http://api:5000")
    .trim()
    .replace(/\/+$/, "");
  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }
  return `http://${raw}`;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<ApiResult<T>> {
  const { body, cookieHeader, headers: extraHeaders, ...rest } = options;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;

  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (cookieHeader) {
    headers["Cookie"] = cookieHeader;
  }
  if (extraHeaders) {
    const incoming = new Headers(extraHeaders);
    incoming.forEach((value, key) => {
      headers[key] = value;
    });
  }

  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    ...rest,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = (await response.json()) as T;
  return {
    ok: response.ok,
    status: response.status,
    data,
  };
}

export async function getHealth(): Promise<
  ApiResult<HealthResponse | HealthErrorResponse>
> {
  return apiFetch<HealthResponse | HealthErrorResponse>("/api/v1/health");
}

export async function login(
  payload: LoginRequest,
): Promise<ApiResult<UserResponse | ApiErrorResponse>> {
  return apiFetch<UserResponse | ApiErrorResponse>("/api/v1/auth/login", {
    method: "POST",
    body: payload,
  });
}

export async function refreshSession(
  cookieHeader?: string,
): Promise<ApiResult<UserResponse | ErrorResponse>> {
  return apiFetch<UserResponse | ErrorResponse>("/api/v1/auth/refresh", {
    method: "POST",
    cookieHeader,
  });
}

export async function logout(): Promise<ApiResult<StatusOkResponse>> {
  return apiFetch<StatusOkResponse>("/api/v1/auth/logout", {
    method: "POST",
  });
}

export async function getMe(
  cookieHeader?: string,
): Promise<ApiResult<UserResponse | ErrorResponse>> {
  return apiFetch<UserResponse | ErrorResponse>("/api/v1/auth/me", {
    method: "GET",
    cookieHeader,
  });
}

export async function changePassword(
  payload: ChangePasswordRequest,
): Promise<ApiResult<UserResponse | ApiErrorResponse>> {
  return apiFetch<UserResponse | ApiErrorResponse>(
    "/api/v1/auth/change-password",
    {
      method: "POST",
      body: payload,
    },
  );
}

export async function updatePreferences(
  payload: PreferencesUpdateRequest,
): Promise<ApiResult<UserResponse | ApiErrorResponse>> {
  return apiFetch<UserResponse | ApiErrorResponse>(
    "/api/v1/auth/me/preferences",
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export interface ListUsersFilters {
  role?: UserRole;
  is_active?: boolean;
  q?: string;
}

export async function listUsers(
  filters: ListUsersFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<UserListResponse | ErrorResponse>> {
  const params = new URLSearchParams();
  if (filters.role) {
    params.set("role", filters.role);
  }
  if (filters.is_active !== undefined) {
    params.set("is_active", String(filters.is_active));
  }
  if (filters.q && filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  const query = params.toString();
  const path = query ? `/api/v1/admin/users?${query}` : "/api/v1/admin/users";
  return apiFetch<UserListResponse | ErrorResponse>(path, {
    method: "GET",
    cookieHeader,
  });
}

export async function createUser(
  payload: CreateUserRequest,
): Promise<ApiResult<UserResponse | ApiErrorResponse>> {
  return apiFetch<UserResponse | ApiErrorResponse>("/api/v1/admin/users", {
    method: "POST",
    body: payload,
  });
}

export async function updateUser(
  userId: string,
  payload: UpdateUserRequest,
): Promise<ApiResult<UserResponse | ApiErrorResponse>> {
  return apiFetch<UserResponse | ApiErrorResponse>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export interface ListSectionsFilters {
  grade_status?: GradeStatus;
  semester_id?: string;
}

function buildSectionQueryPath(
  basePath: string,
  filters: ListSectionsFilters = {},
): string {
  const params = new URLSearchParams();
  if (filters.grade_status) {
    params.set("grade_status", filters.grade_status);
  }
  if (filters.semester_id && filters.semester_id.trim()) {
    params.set("semester_id", filters.semester_id.trim());
  }
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export async function listInstructorSections(
  filters: ListSectionsFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<SectionListResponse | ErrorResponse>> {
  return apiFetch<SectionListResponse | ErrorResponse>(
    buildSectionQueryPath("/api/v1/instructor/me/sections", filters),
    {
      method: "GET",
      cookieHeader,
    },
  );
}

export async function listAdminSections(
  filters: ListSectionsFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<SectionListResponse | ErrorResponse>> {
  return apiFetch<SectionListResponse | ErrorResponse>(
    buildSectionQueryPath("/api/v1/admin/sections", filters),
    {
      method: "GET",
      cookieHeader,
    },
  );
}

export async function getSectionGrades(
  sectionId: string,
  cookieHeader?: string,
): Promise<ApiResult<SectionGradeSheetResponse | ErrorResponse>> {
  return apiFetch<SectionGradeSheetResponse | ErrorResponse>(
    `/api/v1/sections/${encodeURIComponent(sectionId)}/grades`,
    {
      method: "GET",
      cookieHeader,
    },
  );
}

export async function saveDraftGrades(
  sectionId: string,
  payload: BulkDraftGradesRequest,
): Promise<ApiResult<SectionGradeSheetResponse | ApiErrorResponse>> {
  return apiFetch<SectionGradeSheetResponse | ApiErrorResponse>(
    `/api/v1/sections/${encodeURIComponent(sectionId)}/grades`,
    {
      method: "PUT",
      body: payload,
    },
  );
}

export async function submitSectionGrades(
  sectionId: string,
): Promise<ApiResult<SectionGradeSheetResponse | ErrorResponse>> {
  return apiFetch<SectionGradeSheetResponse | ErrorResponse>(
    `/api/v1/sections/${encodeURIComponent(sectionId)}/grades/submit`,
    {
      method: "POST",
    },
  );
}

export async function returnSectionGrades(
  sectionId: string,
  payload?: ReturnGradesRequest,
): Promise<ApiResult<SectionGradeSheetResponse | ApiErrorResponse>> {
  return apiFetch<SectionGradeSheetResponse | ApiErrorResponse>(
    `/api/v1/sections/${encodeURIComponent(sectionId)}/grades/return`,
    payload !== undefined
      ? { method: "POST", body: payload }
      : { method: "POST" },
  );
}

export async function publishLockSectionGrades(
  sectionId: string,
): Promise<ApiResult<SectionGradeSheetResponse | ErrorResponse>> {
  return apiFetch<SectionGradeSheetResponse | ErrorResponse>(
    `/api/v1/sections/${encodeURIComponent(sectionId)}/grades/publish-lock`,
    {
      method: "POST",
    },
  );
}

export async function overrideGrade(
  gradeId: string,
  payload: GradeOverrideRequest,
): Promise<ApiResult<GradeResponse | ApiErrorResponse>> {
  return apiFetch<GradeResponse | ApiErrorResponse>(
    `/api/v1/grades/${encodeURIComponent(gradeId)}/override`,
    {
      method: "POST",
      body: payload,
    },
  );
}

export async function getMyGrades(
  cookieHeader?: string,
): Promise<ApiResult<StudentAcademicSummaryResponse | ErrorResponse>> {
  return apiFetch<StudentAcademicSummaryResponse | ErrorResponse>(
    "/api/v1/student/me/grades",
    {
      method: "GET",
      cookieHeader,
    },
  );
}

export async function getStudentAcademicSummary(
  studentId: string,
  cookieHeader?: string,
): Promise<ApiResult<StudentAcademicSummaryResponse | ErrorResponse>> {
  return apiFetch<StudentAcademicSummaryResponse | ErrorResponse>(
    `/api/v1/students/${encodeURIComponent(studentId)}/academic-summary`,
    {
      method: "GET",
      cookieHeader,
    },
  );
}

export function getMyTranscriptPdfUrl(): string {
  return "/api/v1/student/me/transcript.pdf";
}

export function getStudentTranscriptPdfUrl(studentId: string): string {
  return `/api/v1/students/${encodeURIComponent(studentId)}/transcript.pdf`;
}

// ---------------------------------------------------------------------------
// M3: Academic Catalog (Faculties, Majors, Courses)
// ---------------------------------------------------------------------------

export interface ListFacultiesFilters {
  is_active?: boolean;
  q?: string;
}

export async function listFaculties(
  filters: ListFacultiesFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<FacultyListResponse | ErrorResponse>> {
  const params = new URLSearchParams();
  if (filters.is_active !== undefined) {
    params.set("is_active", String(filters.is_active));
  }
  if (filters.q && filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  const query = params.toString();
  const path = query ? `/api/v1/faculties?${query}` : "/api/v1/faculties";
  return apiFetch<FacultyListResponse | ErrorResponse>(path, {
    method: "GET",
    cookieHeader,
  });
}

export async function createFaculty(
  payload: CreateFacultyRequest,
): Promise<ApiResult<FacultyResponse | ApiErrorResponse>> {
  return apiFetch<FacultyResponse | ApiErrorResponse>("/api/v1/faculties", {
    method: "POST",
    body: payload,
  });
}

export async function updateFaculty(
  facultyId: string,
  payload: UpdateFacultyRequest,
): Promise<ApiResult<FacultyResponse | ApiErrorResponse>> {
  return apiFetch<FacultyResponse | ApiErrorResponse>(
    `/api/v1/faculties/${encodeURIComponent(facultyId)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export interface ListMajorsFilters {
  faculty_id?: string;
  is_active?: boolean;
  q?: string;
}

export async function listMajors(
  filters: ListMajorsFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<MajorListResponse | ErrorResponse>> {
  const params = new URLSearchParams();
  if (filters.faculty_id && filters.faculty_id.trim()) {
    params.set("faculty_id", filters.faculty_id.trim());
  }
  if (filters.is_active !== undefined) {
    params.set("is_active", String(filters.is_active));
  }
  if (filters.q && filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  const query = params.toString();
  const path = query ? `/api/v1/majors?${query}` : "/api/v1/majors";
  return apiFetch<MajorListResponse | ErrorResponse>(path, {
    method: "GET",
    cookieHeader,
  });
}

export async function createMajor(
  payload: CreateMajorRequest,
): Promise<ApiResult<MajorResponse | ApiErrorResponse>> {
  return apiFetch<MajorResponse | ApiErrorResponse>("/api/v1/majors", {
    method: "POST",
    body: payload,
  });
}

export async function updateMajor(
  majorId: string,
  payload: UpdateMajorRequest,
): Promise<ApiResult<MajorResponse | ApiErrorResponse>> {
  return apiFetch<MajorResponse | ApiErrorResponse>(
    `/api/v1/majors/${encodeURIComponent(majorId)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export interface ListCoursesFilters {
  major_id?: string;
  faculty_id?: string;
  is_active?: boolean;
  q?: string;
}

export async function listCourses(
  filters: ListCoursesFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<CourseListResponse | ErrorResponse>> {
  const params = new URLSearchParams();
  if (filters.major_id && filters.major_id.trim()) {
    params.set("major_id", filters.major_id.trim());
  }
  if (filters.faculty_id && filters.faculty_id.trim()) {
    params.set("faculty_id", filters.faculty_id.trim());
  }
  if (filters.is_active !== undefined) {
    params.set("is_active", String(filters.is_active));
  }
  if (filters.q && filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  const query = params.toString();
  const path = query ? `/api/v1/courses?${query}` : "/api/v1/courses";
  return apiFetch<CourseListResponse | ErrorResponse>(path, {
    method: "GET",
    cookieHeader,
  });
}

export async function createCourse(
  payload: CreateCourseRequest,
): Promise<ApiResult<CourseResponse | ApiErrorResponse>> {
  return apiFetch<CourseResponse | ApiErrorResponse>("/api/v1/courses", {
    method: "POST",
    body: payload,
  });
}

export async function updateCourse(
  courseId: string,
  payload: UpdateCourseRequest,
): Promise<ApiResult<CourseResponse | ApiErrorResponse>> {
  return apiFetch<CourseResponse | ApiErrorResponse>(
    `/api/v1/courses/${encodeURIComponent(courseId)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

// ---------------------------------------------------------------------------
// M3: Semesters & Managed Sections
// ---------------------------------------------------------------------------

export interface ListSemestersFilters {
  status?: SemesterStatus;
  academic_year?: string;
}

export async function listSemesters(
  filters: ListSemestersFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<SemesterListResponse | ErrorResponse>> {
  const params = new URLSearchParams();
  if (filters.status) {
    params.set("status", filters.status);
  }
  if (filters.academic_year && filters.academic_year.trim()) {
    params.set("academic_year", filters.academic_year.trim());
  }
  const query = params.toString();
  const path = query ? `/api/v1/semesters?${query}` : "/api/v1/semesters";
  return apiFetch<SemesterListResponse | ErrorResponse>(path, {
    method: "GET",
    cookieHeader,
  });
}

export async function createSemester(
  payload: CreateSemesterRequest,
): Promise<ApiResult<SemesterResponse | ApiErrorResponse>> {
  return apiFetch<SemesterResponse | ApiErrorResponse>("/api/v1/semesters", {
    method: "POST",
    body: payload,
  });
}

export async function updateSemester(
  semesterId: string,
  payload: UpdateSemesterRequest,
): Promise<ApiResult<SemesterResponse | ApiErrorResponse>> {
  return apiFetch<SemesterResponse | ApiErrorResponse>(
    `/api/v1/semesters/${encodeURIComponent(semesterId)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export interface ListManagedSectionsFilters {
  semester_id?: string;
  course_id?: string;
  instructor_id?: string;
  shift?: StudyShift;
  grade_status?: GradeStatus;
}

export async function listManagedSections(
  filters: ListManagedSectionsFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<ManagedSectionListResponse | ErrorResponse>> {
  const params = new URLSearchParams();
  if (filters.semester_id && filters.semester_id.trim()) {
    params.set("semester_id", filters.semester_id.trim());
  }
  if (filters.course_id && filters.course_id.trim()) {
    params.set("course_id", filters.course_id.trim());
  }
  if (filters.instructor_id && filters.instructor_id.trim()) {
    params.set("instructor_id", filters.instructor_id.trim());
  }
  if (filters.shift) {
    params.set("shift", filters.shift);
  }
  if (filters.grade_status) {
    params.set("grade_status", filters.grade_status);
  }
  const query = params.toString();
  const path = query ? `/api/v1/sections?${query}` : "/api/v1/sections";
  return apiFetch<ManagedSectionListResponse | ErrorResponse>(path, {
    method: "GET",
    cookieHeader,
  });
}

export async function createSection(
  payload: CreateSectionRequest,
): Promise<ApiResult<ManagedSectionResponse | ApiErrorResponse>> {
  return apiFetch<ManagedSectionResponse | ApiErrorResponse>(
    "/api/v1/sections",
    {
      method: "POST",
      body: payload,
    },
  );
}

export async function updateSection(
  sectionId: string,
  payload: UpdateSectionRequest,
): Promise<ApiResult<ManagedSectionResponse | ApiErrorResponse>> {
  return apiFetch<ManagedSectionResponse | ApiErrorResponse>(
    `/api/v1/sections/${encodeURIComponent(sectionId)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

// ---------------------------------------------------------------------------
// M3: Student Directory & Self-Profile
// ---------------------------------------------------------------------------

export interface ListStudentsFilters {
  page?: number;
  page_size?: number;
  q?: string;
  faculty_id?: string;
  major_id?: string;
  degree_level?: DegreeLevel;
  generation?: number;
  student_type?: StudentType;
  foundation_year_status?: FoundationYearStatus;
  study_shift?: StudyShift;
  enrollment_status?: StudentEnrollmentStatus;
}

export async function listStudents(
  filters: ListStudentsFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<StudentListResponse | ErrorResponse>> {
  const params = new URLSearchParams();
  if (filters.page !== undefined) {
    params.set("page", String(filters.page));
  }
  if (filters.page_size !== undefined) {
    params.set("page_size", String(filters.page_size));
  }
  if (filters.q && filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  if (filters.faculty_id && filters.faculty_id.trim()) {
    params.set("faculty_id", filters.faculty_id.trim());
  }
  if (filters.major_id && filters.major_id.trim()) {
    params.set("major_id", filters.major_id.trim());
  }
  if (filters.degree_level) {
    params.set("degree_level", filters.degree_level);
  }
  if (filters.generation !== undefined) {
    params.set("generation", String(filters.generation));
  }
  if (filters.student_type) {
    params.set("student_type", filters.student_type);
  }
  if (filters.foundation_year_status) {
    params.set("foundation_year_status", filters.foundation_year_status);
  }
  if (filters.study_shift) {
    params.set("study_shift", filters.study_shift);
  }
  if (filters.enrollment_status) {
    params.set("enrollment_status", filters.enrollment_status);
  }
  const query = params.toString();
  const path = query ? `/api/v1/students?${query}` : "/api/v1/students";
  return apiFetch<StudentListResponse | ErrorResponse>(path, {
    method: "GET",
    cookieHeader,
  });
}

export async function createStudent(
  payload: CreateStudentRequest,
): Promise<ApiResult<StudentProfileResponse | ApiErrorResponse>> {
  return apiFetch<StudentProfileResponse | ApiErrorResponse>(
    "/api/v1/students",
    {
      method: "POST",
      body: payload,
    },
  );
}

export async function getStudent(
  studentId: string,
  cookieHeader?: string,
): Promise<ApiResult<StudentProfileResponse | ErrorResponse>> {
  return apiFetch<StudentProfileResponse | ErrorResponse>(
    `/api/v1/students/${encodeURIComponent(studentId)}`,
    {
      method: "GET",
      cookieHeader,
    },
  );
}

export async function updateStudent(
  studentId: string,
  payload: UpdateStudentRequest,
): Promise<ApiResult<StudentProfileResponse | ApiErrorResponse>> {
  return apiFetch<StudentProfileResponse | ApiErrorResponse>(
    `/api/v1/students/${encodeURIComponent(studentId)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export async function getMyStudentProfile(
  cookieHeader?: string,
): Promise<ApiResult<StudentProfileResponse | ErrorResponse>> {
  return apiFetch<StudentProfileResponse | ErrorResponse>(
    "/api/v1/student/me/profile",
    {
      method: "GET",
      cookieHeader,
    },
  );
}

// ---------------------------------------------------------------------------
// M3: Registrar Enrollments & Section Rosters
// ---------------------------------------------------------------------------

export interface ListEnrollmentsFilters {
  page?: number;
  page_size?: number;
  section_id?: string;
  student_id?: string;
  semester_id?: string;
  status?: EnrollmentStatus;
}

export async function listEnrollments(
  filters: ListEnrollmentsFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<EnrollmentListResponse | ErrorResponse>> {
  const params = new URLSearchParams();
  if (filters.page !== undefined) {
    params.set("page", String(filters.page));
  }
  if (filters.page_size !== undefined) {
    params.set("page_size", String(filters.page_size));
  }
  if (filters.section_id && filters.section_id.trim()) {
    params.set("section_id", filters.section_id.trim());
  }
  if (filters.student_id && filters.student_id.trim()) {
    params.set("student_id", filters.student_id.trim());
  }
  if (filters.semester_id && filters.semester_id.trim()) {
    params.set("semester_id", filters.semester_id.trim());
  }
  if (filters.status) {
    params.set("status", filters.status);
  }
  const query = params.toString();
  const path = query ? `/api/v1/enrollments?${query}` : "/api/v1/enrollments";
  return apiFetch<EnrollmentListResponse | ErrorResponse>(path, {
    method: "GET",
    cookieHeader,
  });
}

export async function createEnrollment(
  payload: CreateEnrollmentRequest,
): Promise<
  ApiResult<
    CreateEnrollmentResponse | CapacityErrorResponse | ValidationErrorResponse
  >
> {
  return apiFetch<
    CreateEnrollmentResponse | CapacityErrorResponse | ValidationErrorResponse
  >("/api/v1/enrollments", {
    method: "POST",
    body: payload,
  });
}

export async function updateEnrollment(
  enrollmentId: string,
  payload: UpdateEnrollmentRequest,
): Promise<ApiResult<EnrollmentResponse | ApiErrorResponse>> {
  return apiFetch<EnrollmentResponse | ApiErrorResponse>(
    `/api/v1/enrollments/${encodeURIComponent(enrollmentId)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export async function getSectionRoster(
  sectionId: string,
  options: { include_dropped?: boolean } = {},
  cookieHeader?: string,
): Promise<ApiResult<SectionRosterResponse | ErrorResponse>> {
  const params = new URLSearchParams();
  if (options.include_dropped !== undefined) {
    params.set("include_dropped", String(options.include_dropped));
  }
  const query = params.toString();
  const basePath = `/api/v1/sections/${encodeURIComponent(sectionId)}/roster`;
  const path = query ? `${basePath}?${query}` : basePath;
  return apiFetch<SectionRosterResponse | ErrorResponse>(path, {
    method: "GET",
    cookieHeader,
  });
}

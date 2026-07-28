# Hyrewyse MCP — Tool Reference

This reference matches the Elysia MCP server (`hyrewyse-mcp` v2). Tool results are returned as
JSON in the MCP text content. All write tools are synchronous from the caller's perspective:
keep the tool call open until it returns a completed result or an error.

## Job tools

### `list_jobs` — `mcp:jobs.read`

Optional arguments:

| Field | Type | Notes |
|---|---|---|
| `page` | positive integer | Default 1 |
| `per_page` | integer 1–100 | Default 20 |
| `company` | string | Company filter |
| `job_title` | string | Job-title filter |
| `location` | string | Location filter |
| `status` | string | Status filter |

Returns `{ items, total, page, per_page, total_pages, has_next, has_prev }`.

### `get_job` — `mcp:jobs.read`

Arguments: `{ "jd_id": "<job id>" }`.

Returns the job row, including `extracted_info`, or `null` when it does not exist.

### `create_job` — `mcp:jobs.write`

Persist a JD that the calling agent has already extracted.

```ts
{
  raw_text: string
  extracted_info: {
    job_title: string
    company: string
    location: string
    employment_type: string
    experience_required: string
    salary_range: string | null
    salary_details: {
      minimum: number | null
      maximum: number | null
      currency: string | null
      period: string | null
    }
    minimum_experience_years: number | null
    maximum_experience_years: number | null
    seniority: string | null
    required_skills: string[]
    nice_to_have_skills: string[]
    tech_stack: string[]
    responsibilities: string[]
    qualifications: string[]
    education_required: string | null
    department: string | null
    remote_policy: string
    domain: string | null
    summary: string
  }
}
```

Every `extracted_info` field is required; use `null` and `[]` where the source is silent.
The authenticated MCP identity is recorded as `added_by`; callers cannot override it.

Returns `{ "jd_id": "<uuid>", "status": "completed" }`.

### `search_recruitment` — `mcp:jobs.read`

```ts
{
  query: string
  result_type?: "all" | "job_description" | "resume"
  page?: number
  per_page?: number // 1–100
}
```

Returns a paginated mixture of job and resume search results.

## Resume tools

### `list_resumes` — `mcp:resumes.read`

```ts
{
  jd_id: string
  page?: number
  per_page?: number // 1–100
  candidate_name?: string
  hiring_status?: string
}
```

Returns a paginated candidate list with joined evaluation fields.

### `get_resume` — `mcp:resumes.read`

Arguments: `{ "jd_id": "<job id>", "resume_id": "<resume id>" }`.

Returns the candidate and evaluation, or `null` when the job-scoped candidate does not exist.

### `create_resume` — `mcp:resumes.write`

Persist a parsed resume and evaluation produced by the calling agent.

```ts
{
  jd_id: string
  raw_text: string
  extracted_info: {
    candidate_name: string
    email: string | null
    phone: string | null
    location: string | null
    summary: string | null
    total_experience: number
    current_title: string | null
    current_company: string | null
    skills: string[]
    companies_worked_for: string[]
    experience: Array<{
      company: string
      title: string
      start_date: string
      end_date: string | null
      description: string
      roles_and_responsibilities: string[]
      projects: Array<{
        name: string
        description: string
        technologies: string[]
        responsibilities: string[]
        outcomes: string[]
      }>
    }>
    education: Array<{
      institution: string
      degree: string
      field: string | null
      graduation_year: string | null
    }>
    certifications: string[]
    languages: string[]
  }
  evaluation: {
    overall_score: number // 0–100
    role_fit_score: number // 0–100
    technical_skill_score: number // 0–100
    key_skills_missing: string[]
    skills_matched: string[]
    final_recommendation: "Strong Yes" | "Yes" | "Maybe" | "No" | "Strong No"
    evaluation_summary: string
    confidence: number // 0–100
    strengths: string[]
    concerns: string[]
    criteria: Array<{
      requirement: string
      status: "met" | "partial" | "missing" | "unknown"
      score: number // 0–100
      weight: number // 0–100
      evidence: Array<{
        source: "resume"
        path: string
        detail: string
      }>
      rationale: string
    }>
  }
}
```

Returns:

- New candidate: `{ "resume_id": "<uuid>", "status": "completed", "overall_score": 88 }`
- Duplicate text under the same job: `{ "resume_id": "<existing>", "status": "skipped" }`

### `upload_resume` — `mcp:resumes.write`

Use only when the caller cannot read the raw file.

```ts
{
  jd_id: string
  filename: string
  content_type?: string // defaults to application/octet-stream
  base64: string
}
```

The server decodes, parses, extracts, evaluates, and persists the file before returning. The result
is an array because the underlying operation uses the same batch result shape as the HTTP API:

```json
[
  {
    "resume_id": "<uuid>",
    "status": "completed",
    "overall_score": 88
  }
]
```

A duplicate returns `status: "skipped"`. There is no workflow id and no polling tool.

## Question tools

The three categories are `screening`, `technical`, and `behavioral`.

### `get_<category>_questions` — `mcp:questions.read`

Concrete tool names:

- `get_screening_questions`
- `get_technical_questions`
- `get_behavioral_questions`

All accept:

```ts
{
  jd_id: string
  resume_id: string
  page?: number
  per_page?: number // 1–100
}
```

They return `{ items, total, page, per_page, total_pages, has_next, has_prev }`, newest first. Each
item includes its `question_type`, `difficulty`, timestamps, and `questions_generated`.

### `generate_<category>_questions` — `mcp:questions.write`

Concrete tool names:

- `generate_screening_questions`
- `generate_technical_questions`
- `generate_behavioral_questions`

All accept:

```ts
{
  jd_id: string
  resume_id: string
  difficulty?: number // 1–5, default 1
  previous_assessment_score?: number // 0–100; deterministically adjusts difficulty
  num_questions?: number // 1–30, default 10
  extra_topics?: string
}
```

The server generates and stores the complete set before returning:

```ts
{
  question_id: string
  status: "completed"
  questions: {
    questions: InterviewQuestion[]
  }
}
```

There is no `run_id`; do not poll after this call.

### `add_interview_questions` — `mcp:questions.write`

Store questions authored by the caller or supplied by the user.

```ts
{
  jd_id: string
  resume_id: string
  question_type?: "screening" | "technical" | "behavioral" // default screening
  difficulty?: number // 1–5, default 1
  questions: InterviewQuestion[]
}

type InterviewQuestion = {
  category: "screening" | "technical" | "behavioral"
  difficulty: number // 1–5
  competency: string
  question: string
  intent: string
  evidence_target: string
  key_points: string[]
  red_flags: string[]
  follow_ups: string[]
}
```

Keep each question's `category` aligned with the call's `question_type`.

Returns `{ "question_id": "<uuid>", "status": "completed" }`.

## OAuth scope map

This table is intentionally one row per concrete MCP tool. Keep it synchronized with
`contracts/hyrewyse-integration.v2.json`; the contract check rejects missing, extra, duplicate, or
incorrectly scoped rows.

| Tool | Required scope |
|---|---|
| `list_jobs` | `mcp:jobs.read` |
| `get_job` | `mcp:jobs.read` |
| `create_job` | `mcp:jobs.write` |
| `search_recruitment` | `mcp:jobs.read` |
| `list_resumes` | `mcp:resumes.read` |
| `get_resume` | `mcp:resumes.read` |
| `upload_resume` | `mcp:resumes.write` |
| `create_resume` | `mcp:resumes.write` |
| `get_screening_questions` | `mcp:questions.read` |
| `get_technical_questions` | `mcp:questions.read` |
| `get_behavioral_questions` | `mcp:questions.read` |
| `generate_screening_questions` | `mcp:questions.write` |
| `generate_technical_questions` | `mcp:questions.write` |
| `generate_behavioral_questions` | `mcp:questions.write` |
| `add_interview_questions` | `mcp:questions.write` |

The migrated server has no workflow scope or workflow-status tool.

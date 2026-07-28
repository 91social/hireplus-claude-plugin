---
name: hyrewyse-recruiting
description: Drive the Hyrewyse recruitment platform through its MCP server. Use when the user wants to create a job description, add or screen candidate resumes, score a candidate against a job, generate interview questions, or browse jobs/resumes on Hyrewyse. Critically, this skill teaches the "client-side intelligence" write tools (create_job, create_resume, add_interview_questions) where YOU extract the structured data and scores from the source text and submit them — the server runs no LLM of its own for these.
license: MIT
metadata:
  author: 91social
  version: "1.3.0"
  repository: https://github.com/91social/hyrewyseplatform
---

# Hyrewyse Recruiting (MCP)

Hyrewyse is an AI recruitment platform. Its backend exposes a remote **MCP server** with OAuth 2.1
auth. This skill teaches you to use those tools well — especially the **client-side intelligence**
write tools, where *you* (the calling agent) do the extraction and scoring and submit structured
data for direct storage.

## When to use this skill

Use it when the user asks to:

- Create / register a **job description** (JD) on Hyrewyse.
- Add a **candidate resume** to a job, with or without an evaluation score.
- **Score / evaluate** a candidate against a job.
- Generate **interview questions** for a candidate.
- Browse jobs or candidates (`list_jobs`, `get_job`, `list_resumes`, `get_resume`,
  `search_recruitment`).

If the Hyrewyse MCP tools are not connected, tell the user to connect the Hyrewyse MCP server first
(see [Connecting](#connecting-scopes--auth)).

## The core idea: client-side intelligence

Hyrewyse has **two write paths**. Pick deliberately:

| You have… | Use | Who extracts / scores |
|-----------|-----|-----------------------|
| The JD / resume **text** (or you can read it) | `create_job`, `create_resume`, `add_interview_questions` | **YOU** — read the text, produce the structured fields + scores, submit them. Stored immediately. |
| A raw **file** (PDF/DOCX bytes) you can't read here | `upload_resume` | **The server** — runs AI SDK extraction + evaluation and returns the completed result in the same call. |

For the client-side tools, the server **trusts and stores** the structured payload you send. There is
no server-side LLM cleanup. So the quality of the JD fields, the parsed resume, and the candidate
score is entirely **your** responsibility. Extract carefully and score honestly.

> Rule of thumb: if you can see/read the source text, prefer `create_resume` (you extract + score) so
> the record is complete instantly. Only fall back to `upload_resume` when all you have is an opaque
> file you cannot parse in this session.

## Tool catalog

Reads:

| Tool | Scope | Purpose |
|------|-------|---------|
| `list_jobs` | `mcp:jobs.read` | List JDs, with filters (`company`, `job_title`, `location`, `status`) + pagination. |
| `get_job` | `mcp:jobs.read` | Fetch one JD (with its `extracted_info`) by `jd_id`. |
| `search_recruitment` | `mcp:jobs.read` | Search job and resume records. |
| `list_resumes` | `mcp:resumes.read` | List candidates for a JD (with scores), filter by `candidate_name` and `hiring_status`. |
| `get_resume` | `mcp:resumes.read` | Fetch one candidate and evaluation by `jd_id` and `resume_id`. |
| `get_screening_questions` | `mcp:questions.read` | Fetch stored screening questions (with `key_points`) for a candidate. |
| `get_technical_questions` | `mcp:questions.read` | Fetch stored technical questions for a candidate. |
| `get_behavioral_questions` | `mcp:questions.read` | Fetch stored behavioral questions for a candidate. |

Writes — client-side intelligence (you supply structured data):

| Tool | Scope | You supply |
|------|-------|------------|
| `create_job` | `mcp:jobs.write` | `raw_text` + `extracted_info` (parsed JD fields). |
| `create_resume` | `mcp:resumes.write` | `jd_id` + `raw_text` + `extracted_info` (parsed resume) + `evaluation` (your scoring). |
| `add_interview_questions` | `mcp:questions.write` | `jd_id` + `resume_id` + `questions[]` (each with `key_points`). |

Writes — server-side intelligence (the platform's own AI completes the work before returning):

| Tool | Scope | You supply |
|------|-------|------------|
| `upload_resume` | `mcp:resumes.write` | `jd_id` + `filename` + `base64` (+ `content_type`). Returns completed/skipped resume results. |
| `generate_screening_questions` | `mcp:questions.write` | `jd_id` + `resume_id` (+ difficulty/progression/count/topics). |
| `generate_technical_questions` | `mcp:questions.write` | `jd_id` + `resume_id` (+ difficulty/progression/count/topics). |
| `generate_behavioral_questions` | `mcp:questions.write` | `jd_id` + `resume_id` (+ difficulty/progression/count/topics). |

Full field-by-field schemas and copy-paste JSON examples are in
[references/tool-reference.md](references/tool-reference.md). Read it before your first write call.

## The recruiting flow

```
create_job ──► (per candidate) create_resume ──► add_interview_questions
   │                  │  extract + score the candidate          │  generate Q's from JD + resume
   └─ jd_id           └─ resume_id                              └─ stored against (jd_id, resume_id)
```

1. **Create the job.** Read the JD text. Extract `job_title`, `company`, `required_skills`,
   `responsibilities`, etc. Call `create_job`. Keep the returned `jd_id`.
2. **Add each candidate.** Read the resume. Extract the candidate fields. Then **evaluate the
   candidate against the JD** — produce the 0–100 scores, `skills_matched` / `key_skills_missing`,
   a `final_recommendation`, and a short `evaluation_summary`. Call `create_resume`. Keep `resume_id`.
3. **Generate questions.** Default to the platform's own synchronous generation
   (`generate_screening_questions`, `generate_technical_questions`, or
   `generate_behavioral_questions`). Author questions yourself and store with
   `add_interview_questions` (`question_type` `"screening"`, `"technical"`, or
   `"behavioral"`) ONLY when the user explicitly asks you to write them; also use
   `add_interview_questions` to save questions the user provides. Before storing a set yourself,
   check the matching `get_*_questions` tool — if a set already exists, ask the user whether to
   **replace** it (store the new set; newest wins) or **merge** (combine with the latest set,
   dedupe, store as one new set). The dedicated `generate-screening-questions` and
   `generate-interview-questions` skills carry the full playbooks; `interview-oncall` uses the
   stored questions as a live-interview rubric.

## Doing the extraction & scoring well

- **JD `extracted_info`:** `job_title` and `company` are required. Fill `required_skills`,
  `responsibilities`, `qualifications` from the text — don't invent. Use `null` for unknown
  single-value fields (`salary_range`, `education_required`), `[]` for unknown lists.
- **Resume `extracted_info`:** `candidate_name` is required. Capture `skills`, `total_experience`
  (years, decimal), and the `experience` / `education` arrays. Leave unknowns `null` / `[]`.
- **`evaluation` (scoring):** Be objective and base scores on concrete evidence in the resume vs the
  JD's `required_skills`.
  - `overall_score` — holistic fit (0–100).
  - `role_fit_score` — experience vs the role's responsibilities.
  - `technical_skill_score` — skills vs the JD's required skills.
  - `skills_matched` / `key_skills_missing` — drawn from the JD's required skills.
  - `final_recommendation` — exactly one of `Strong Yes`, `Yes`, `Maybe`, `No`, `Strong No`.
  - `evaluation_summary` — 2–3 sentences on strengths and gaps.

## Reading results back

- A candidate created via `create_resume` is stored `completed` and appears in `list_resumes` for its
  JD **with the evaluation joined** (`overall_score`, `final_recommendation`, etc.).
- `create_resume` **dedupes** on the resume text per job: a re-submit of the same `raw_text` returns
  `{ status: "skipped", resume_id: <existing> }`. Treat that as success, not an error.
- A missing `jd_id` (or `resume_id` for questions) returns `{ status: "error", message }` — surface the
  message; don't retry blindly.

## upload_resume (raw file) path

Only when you cannot read the file yourself:

1. Call `upload_resume` with `jd_id`, `filename`, `base64`, and the optional `content_type`.
2. Keep the MCP request open while the server extracts, evaluates, and persists the candidate.
3. Treat either `{ status: "completed" }` or `{ status: "skipped" }` as a terminal success.

## Connecting (scopes & auth)

The Hyrewyse MCP server is an OAuth 2.1 resource server. Connect it in your MCP client; sign in with
your Hyrewyse email + password on the consent page. Request only the scopes you need:

- Browsing only → `mcp:jobs.read mcp:resumes.read`
- Full recruiting flow → `mcp:jobs.read mcp:jobs.write mcp:resumes.read mcp:resumes.write mcp:questions.read mcp:questions.write`

A `403 insufficient_scope` means your token lacks the scope for that tool — re-authorize with the
scope named in the `WWW-Authenticate` header. A `401` means the access token is missing/expired —
re-run the OAuth flow.

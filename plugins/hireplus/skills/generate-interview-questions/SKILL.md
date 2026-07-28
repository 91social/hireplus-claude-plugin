---
name: generate-interview-questions
description: Generate technical or behavioral interview questions for a candidate on Hyrewyse. Use when the user asks to "generate interview questions", "prepare the technical interview", "what should I ask this candidate in the interview", or wants deep technical/behavioral questions tailored to a specific candidate and job. Generation uses the platform's category-specific AI tools by default; Claude authors questions only when explicitly requested.
license: MIT
metadata:
  author: 91social
  version: "1.3.0"
---

# Generate Interview Questions

Interview questions use `question_type: "technical"` or `"behavioral"` and form the **deep
evaluation round**: technical depth, problem-solving, and behavioral evidence, asked by an
interviewer who knows the domain.
For the quick recruiter phone-screen instead, use the `generate-screening-questions` skill.

## Flow

1. **Resolve the candidate and job.** You need a `jd_id` and `resume_id`.
   - Names → ids: `search_recruitment`, or `list_jobs` → `list_resumes` (filter by
     `candidate_name`). Ambiguous matches → show them and ask.
2. **Check prior rounds:**
   - `get_screening_questions` — don't re-ask what the screen already covered; build on it.
   - `get_technical_questions` and `get_behavioral_questions` — inspect the categories the user
     wants. If a matching set exists, show it before doing anything else. For the platform path,
     confirm the user wants a fresh set; for a set you are about to store yourself, follow
     [Saving when a set already exists](#saving-when-a-set-already-exists).
3. **Pick the generation path.** The platform tool is the ONLY default. Never author questions
   yourself unless the user explicitly asks you to (e.g. "you write them", "don't use the
   platform's generator", "I want Claude-written questions"). Wanting "tailored" or "custom"
   questions is NOT an explicit ask.

   | Path | When | How |
   |------|------|-----|
   | **Platform (default)** | Every generation request that doesn't explicitly ask otherwise | Use `generate_technical_questions` and/or `generate_behavioral_questions` with `jd_id`, `resume_id`, and optional difficulty/progression/count/topics. If no category was named, generate technical questions and ask whether a behavioral set is also wanted. |
   | **Claude-authored (explicit request only)** | User explicitly asks YOU to write the questions | Author the questions yourself (playbook below), show the user, then store each category with `add_interview_questions` using `question_type: "technical"` or `"behavioral"`. |
   | **User-provided** | User supplies their own questions to save | Normalize each into the complete question schema, split by category, then store each category separately with `add_interview_questions`. |

4. **Platform path is synchronous:** each generation tool returns
   `{ question_id, status: "completed", questions }`. Show the returned questions directly; use
   the corresponding `get_*_questions` tool only to confirm stored history.
5. **Show the user** the stored set, with key points and the `question_id`.

## Saving when a set already exists

Applies whenever YOU are about to store questions with `add_interview_questions` (user-provided
or explicitly Claude-authored) and the matching category getter shows an existing set. Never
decide silently — show the latest existing set and ask the user:

- **Replace** — store only the new questions as a new set. It becomes the newest set, which is
  what readers (the list commands, `interview-oncall`) use. The API has no delete, so older sets
  remain in history; mention this.
- **Merge** — combine the latest existing set's questions with the new ones (drop exact
  duplicates), and store the combined list as one new set.

If no set exists yet, just save — no prompt needed.

## Claude-authored playbook

Use ONLY when the user has explicitly asked you to author the questions yourself.

Generate 8–10 questions anchored in THIS candidate's background — never generic. Use `get_job`
(requirements, responsibilities) and the candidate's `list_resumes` row (evaluation scores,
`skills_matched`, `key_skills_missing`) as inputs. Mix:

- **Depth probes on matched skills** (3–4): take the candidate's strongest claimed
  skills/projects and go deep — architecture choices, trade-offs, failure modes, "what would
  you change now". A strong candidate has real answers; an inflated resume falls apart here.
- **Gap probes** (1–2): for each key missing skill, test adjacency — can they reason about it
  from first principles even without direct experience?
- **Role-responsibility scenarios** (2–3): turn the JD's `responsibilities` into concrete
  "how would you…" scenarios at this company's scale.
- **Behavioral** (1–2): conflict, ownership, mentorship — matched to the seniority the JD asks for.
- Every stored question supplies its `category`, difficulty 1–5, `competency`, `question`,
  `intent`, `evidence_target`, 2–4 `key_points`, `red_flags`, and `follow_ups`.

Quality bar:

- Each question must reference something real — a project on the resume, a JD responsibility, a
  score gap in the evaluation. If a question would work for any candidate, rewrite it.
- Order the list as an interview arc: warm-up depth probe first, hardest scenario mid-way,
  behavioral near the end.

## If MCP tools are missing

Tell the user to connect the Hyrewyse MCP server (see the `hyrewyse-recruiting` skill). Required
scopes: `mcp:jobs.read mcp:resumes.read mcp:questions.read mcp:questions.write`.

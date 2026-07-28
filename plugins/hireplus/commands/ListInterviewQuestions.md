---
description: List the stored interview (level 1) questions for a candidate on Hyrewyse
argument-hint: <candidate name or resume_id> [job title or jd_id]
---

List the stored TECHNICAL and BEHAVIORAL questions for the candidate given in: $ARGUMENTS

1. Resolve `jd_id` and `resume_id`:
   - If the arguments already look like ids (UUIDs), use them directly.
   - Otherwise resolve names: `search_recruitment` with the candidate name, or `list_jobs`
     (filter by job title) → `list_resumes` (filter by `candidate_name`).
   - If no arguments were given, ask which candidate and job.
   - If several candidates/jobs match, show the matches and ask the user to pick one.
2. Call `get_technical_questions` and `get_behavioral_questions` with the resolved `jd_id` and
   `resume_id`.
3. Present the result:
   - No sets in either category → say none exist and offer to generate them with
     `generate_technical_questions` and/or `generate_behavioral_questions` (see the
     `generate-interview-questions` skill).
   - Otherwise group results under Technical and Behavioral, newest first. Render each question
     with its `key_points`, `red_flags`, and `follow_ups`. Include the set's `question_id`,
     difficulty, and creation time.

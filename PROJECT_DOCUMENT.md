# TrackU (Task Tracker Pro) — Complete Project Document

> Single-source context file for resuming / handing over this project.
> Last updated: 2026-12-11 · Branch: `main` · Latest commit: `47a12a0`

---

## 1. What this project is

**TrackU** (internally "Task Tracker Pro") is a full-stack personal productivity app. Users plan a weekly
schedule of tracked tasks, maintain a simple quick-todo checklist, sync reminders to Google Calendar,
and review analytics.

**Core value:** time tracking per task with multiple daily sessions, weekly templates that can be applied
to any week in one click, and an AI assistant that can create templates conversationally.

### Product surfaces
| Surface | Purpose |
|---|---|
| Day view | One day's tasks + quick todos side by side |
| Week view | 7-day grid of task cards |
| Categories | User-defined task categories (name, color, icon) |
| Templates | Reusable weekly schedules, manual or AI-built, apply-to-week |
| Analytics | Week / month / category stats, missed review |
| AI Assistant | Floating chat panel: insights, create tasks/todos, RAG context |
| AI Template Builder | Conversational weekly-template creation with validated preview |

---

## 2. Tech stack

### Frontend (`frontend/`)
| Concern | Choice |
|---|---|
| Framework | React 18.2 + Create React App (`react-scripts` 5.0.1) |
| Routing | `react-router-dom` 6.20 |
| HTTP | `axios` 1.6 (single instance in `src/services/api.js`) |
| Dates | `luxon` 3.7 (timezone-aware, default `Asia/Kolkata`) |
| Charts | `recharts` 3.8 |
| Toasts | `react-toastify` 9.1 |
| Head/meta | `react-helmet-async` 3.0 |
| Google auth | `@react-oauth/google` |
| Styling | Plain CSS per component + global CSS variables (no Tailwind/CSS modules) |
| Icons | Material Symbols (Google Fonts) + emoji |

### Backend (`backend/`)
| Concern | Choice |
|---|---|
| Runtime | Node.js + Express 4.18 |
| DB | MongoDB via Mongoose 8 |
| Auth | JWT (`jsonwebtoken`) + `bcryptjs` |
| Cache | Upstash Redis (optional; degrades gracefully) |
| Google | `googleapis` 171 (Calendar), `google-auth-library` |
| Email | `nodemailer` (Gmail) + `resend` |
| Dates | `luxon` |
| Validation | Manual controller checks (express-validator is installed but unused) |

### Deployment
- **Frontend:** Vercel static build (`frontend/vercel.json`), `build/` output, SPA rewrite to `index.html`.
- **Backend:** Vercel serverless via filesystem route shims in `backend/api/` that all
  `module.exports = require("../server")`. `maxDuration: 60`, `memory: 1024` in `backend/vercel.json`.
- CORS explicitly allows `localhost:3000` and `*.vercel.app` frontend origins.

---

## 3. Repository structure

```
tasktracking/
├─ backend/
│  ├─ server.js                 Express bootstrap, middleware, route mounts, DB gate
│  ├─ api/                      Vercel filesystem shims -> ../server
│  ├─ config/db.js              Mongoose connection (pooled, retrying)
│  ├─ config/redis.js           Upstash singleton, cache keys + TTLs
│  ├─ middleware/auth.js        protect() JWT -> req.user
│  ├─ models/                   User Task TaskTemplate Todo Category Sleep
│  │                            AssistantConversation AssistantEmbedding
│  │                            TemplateBuilderSession
│  ├─ controllers/              auth task category template todo sleep
│  │                            calendar assistant templateBuilder
│  ├─ routes/                   one router per controller
│  ├─ utils/                    timezone assistantParser templateValidation
│  │                            templateBuilderLLM emailService
│  └─ test-*.js                 ad-hoc verification scripts (plain node)
├─ frontend/
│  ├─ public/                   index.html, favicon.svg, logo.svg, manifest
│  └─ src/
│     ├─ App.jsx                routes + PrivateRoute
│     ├─ context/AuthContext.jsx
│     ├─ pages/                 Dashboard Home Login Register Verify* Legal CalendarCallback
│     ├─ components/            DayCard TaskItem TodoList TemplateSetup
│     │                         TemplateAIBuilder AssistantPanel Analytics CategoryManager
│     │                         Onboarding DayInsight LiveInsightBanner Seo DatePicker
│     ├─ services/              api auth task todo category template templateAI
│     │                         calendar assistant sleep notification keepAlive
│     └─ utils/                 timezone assistantParser
└─ *.md docs                    (this file is the consolidated one)
```

---

## 4. Data model (MongoDB)

### User
`name, email (unique), password (bcrypt, select:false), authProvider[local|google], googleId,
emailVerified, verificationToken(+Expiry), onboardingComplete,
googleCalendar{connected, accessToken, refreshToken, tokenExpiry, calendarId}, createdAt`

### Task  — the tracked unit
`user, name, category(String NAME not id), date(Date), day[mon..sun], isActive,
sessions[{startTime,endTime,duration}], totalTime, plannedTime, isAutomated, completionCount,
order, scheduledStartTime("HH:MM"), scheduledEndTime, notificationsEnabled, notificationTime,
startTime, calendarEventId, missed, missedAt, deleted, deletedAt`
Indexes: `{user,date}`, `{user,category}`, `{user,isActive}`, unique `{user,name,category,date}`

> **Important:** `Task.category` stores the category *name string*, not an ObjectId.

### TaskTemplate
`user, name (unique per user), tasks[], quickTodos[], createdAt, updatedAt`
- `tasks[]`: `{name, category(name), day[mon..sun], plannedTime(ms), isAutomated, completionCount,
  scheduledStartTime, scheduledEndTime, endsNextDay, addToCalendar, reminderMinutes}`
- `quickTodos[]`: `{text, day[sun..sat], deadlineOffsetDays, reminderMinutes, reminderTime}`

### Todo — quick todos
`user, text, completed, date("YYYY-MM-DD"), deadline("YYYY-MM-DD"), isOverdue,
calendarEventId, missed, missedAt, sortOrder, deleted, deletedAt,
reminderMinutes, reminderTime("HH:MM", default "09:00"), notificationsEnabled`

> Reminder fields were added so a trigger set at creation or carried from a template
> survives on the todo and fires in-app, independent of Google Calendar.

### Category
`user, name (unique per user), color, icon`

### Sleep
`user, startTime, endTime, duration(ms), date, isActive`

### AssistantConversation
`user (unique), messages[{role:user|assistant, text}]` — flat chat memory for the assistant panel.

### AssistantEmbedding
`user, type[task|todo|template|category], itemId, itemVersion, content, embedding[]`
Used by the assistant's RAG reranker; unique `{user,type,itemId}`.

### TemplateBuilderSession  ← added for the AI Template Builder
`user, status(11-state enum), requirements(Mixed), draftTemplate(Mixed),
validationErrors[], validationWarnings[], draftVersion, editTemplateId, savedTemplateId,
idempotencyKey, messages[{role,text,at}], events[{type,at}], expiresAt`
Indexes: `{user,status}`, TTL on `expiresAt` (7 days).

---

## 5. API reference

All routes below are JWT-protected unless noted. Auth header: `Authorization: Bearer <token>`.
Timezone header `X-Timezone` is sent by the frontend and used for all date math.

### Auth — `/api/auth`
| Method | Path | Notes |
|---|---|---|
| POST | `/register` | returns `{email, requiresVerification}` |
| POST | `/login` | returns user + token |
| POST | `/google` | credential exchange |
| POST | `/resend-verification` | |
| GET | `/verify-email/:token` | |
| GET | `/profile` 🔒 | |
| PUT | `/onboarding` 🔒 | |

### Tasks — `/api/tasks`
`POST /` · `GET /range?startDate&endDate` · `GET /week/:year/:month/:weekNumber` ·
`PUT /:id` · `DELETE /:id` · `DELETE /day/:date` · `DELETE /week/:year/:month/:weekNumber` ·
`PUT /:id/finish` (manual finish) · `PUT /:id/missed` ·
`GET /analytics/week|month/:...` · `GET /analytics/category/:name` ·
`GET /deleted` · `PUT /:id/restore`

### Categories — `/api/categories`
`GET /` · `POST /` · `PUT /:id` · `DELETE /:id`

### Templates — `/api/templates`
`GET /` · `POST /` · `GET /:id` · `PUT /:id` · `DELETE /:id` ·
`POST /extract-schedule` (AI vision → tasks) ·
`POST /:id/apply/:year/:month/:weekNumber` (materialize into real tasks/todos + optional calendar)

### Todos — `/api/todos`
`GET /` (today + overdue carryover) ·
`POST /` (`{text, deadline?, reminderMinutes?, reminderTime?}`) ·
`PUT /:id` (also accepts `reminderMinutes`, `reminderTime`, `notificationsEnabled`) ·
`DELETE /:id` · `DELETE /clear-completed` · `DELETE /clear-missed` · `DELETE /delete-all` ·
`GET /deleted` · `GET /missed` · `PUT /:id/restore` · `PUT /:id/missed` · `PUT /reorder`

### Calendar — `/api/calendar`
`GET /status` · `GET /auth-url` · `POST /callback` · `DELETE /disconnect` ·
`POST /events` · `DELETE /events/:eventId`

### Sleep — `/api/sleep`
`POST /start` · `PUT /stop` · `GET /active` · `GET /history` · `GET /analytics`

### Assistant — `/api/assistant`
| Method | Path | Notes |
|---|---|---|
| POST | `/message` | main chat: insights / create task / create todo / template edit / conversational (SSE optional) |
| GET | `/history` | stored conversation |
| DELETE | `/history` | clear |
| GET | `/status` | `{configured, provider, model, baseUrl, memoryLimit}` |
| GET | `/daily-insight/:date` | |
| GET | `/weekly-insight/:y/:m/:w` | |
| GET | `/monthly-insight/:y/:m` | |

### AI Template Builder — `/api/assistant/template-sessions`  ← added
| Method | Path | Body / Result |
|---|---|---|
| POST | `/` | `{mode:"create"\|"edit", sourceTemplateId?}` → `201 {session}` |
| GET | `/` | recent 10 sessions |
| GET | `/:id` | `{session, validation}` |
| POST | `/:id/message` | `{message, expectedVersion?}` → `{session, reply, missing?, validation, suggestedActions}` |
| GET | `/:id/preview` | `{draft, draftVersion, validation, canSave}` |
| POST | `/:id/save` | `{idempotencyKey, updateExisting?}` → `201 {template}` (or `{template, idempotent:true}`) |
| DELETE | `/:id` | discard → status `CANCELLED` |

### Health
`GET /` · `GET /api/ping` (no DB) · `GET /api/health` (mongo + redis state)

---

## 6. Feature inventory (existing, must not regress)

1. **Auth** — local + Google sign-in, email verification, JWT sessions.
2. **Tasks** — create per day, categories, planned time, scheduled slots, drag reorder,
   start/pause with multi-session accumulation, manual finish, edit modal (name, spent time slider,
   per-session add/delete, planned time), delete with undo, missed marking (backend only).
3. **Multiple daily sessions** — `Task.sessions[]` with running-active segment.
4. **Quick todos** — add, toggle, edit inline, delete/undo, deadline badges, overdue carryover,
   mark missed, drag reorder, clear completed / delete all.
5. **Templates** — manual builder, import from another template, schedule-photo extraction,
   apply-to-week (from today onward), duplicate-name protection.
6. **Google Calendar** — OAuth popup, per-task/per-todo event creation with reminders,
   template apply auto-creates events where `addToCalendar`, delete-event cleanup.
7. **Analytics** — week/month/category, completion rate, time distribution, missed review.
8. **AI assistant** — floating panel, streaming replies, RAG over tasks/todos/templates,
   deterministic insights, voice input (Web Speech API), conversation memory.
9. **Sleep mode** — pauses active tasks, overlay indicator, per-day tracking.
10. **UX** — light/dark themes (`data-theme`), onboarding tour, responsive mobile layout,
    browser notifications for scheduled tasks, keep-alive pings for serverless.

---

## 7. Work completed in this project phase

### 7.1 Quick-todo missed handling (commit `95e4df4`)
**Problem:** missed todos accumulated in the main list and buried the actionable ones.

**Solution:**
- **Sort order everywhere:** active → missed → completed. Enforced in
  `backend/controllers/todoController.js:getTodos` and mirrored in `TodoList.jsx`.
- **Re-remind prompt:** pressing ✗ on a todo marks it missed and opens a dialog:
  - `🔔 Tomorrow` → reschedules to tomorrow, clears `missed`
  - `📅 Pick date` → custom date reschedule
  - `No, keep parked` → closes, stays in tray
  - `🗑 Remove` → deletes
- **Collapsed "Missed" tray** below active todos (collapsed by default):
  per-item `🔔 re-remind`, `↺ undo`, `× remove`, plus `Clear missed (n)`.
- **New endpoint:** `DELETE /api/todos/clear-missed` (soft-deletes all open missed todos).
- **Service methods:** `todoService.clearMissed()`, `todoService.rescheduleTodo(id, date)`.
- `updateTodo` now accepts `deadline`, `date`, `missed`, `sortOrder`.

**Files:** `backend/controllers/todoController.js`, `backend/routes/todos.js`,
`frontend/src/services/todoService.js`, `frontend/src/components/TodoList.jsx|.css`,
`frontend/src/pages/Dashboard.jsx`.

### 7.2 AI Conversational Template Builder (commit `95e4df4`)
Full PRD-driven feature. See §8 for the deep dive.

### 7.3 Reminder forwarding (templates + quick todos)

**Problem:** reminders only ever reached Google Calendar. Applying a template silently dropped
reminders when Calendar wasn't connected, and a reminder chosen in the quick-todo add form was
never stored on the todo.

**Channel policy: Google Calendar first.** A reminder is created in Calendar at the moment it is
saved, so Google fires it even when TrackU is closed. The browser notifier is a fallback for when
Calendar isn't connected, and it skips any item that already has a `calendarEventId` so the same
reminder never fires twice.

**Solution:**
- `Todo` model gained `reminderMinutes`, `reminderTime` (default `09:00`), `notificationsEnabled`.
- `POST /api/todos` persists the reminder from the add form; `PUT /api/todos/:id` can edit it.
- `applyTemplate` creates a Calendar event for **any task with a reminder or `addToCalendar`**
  (previously `addToCalendar` only), and forwards reminders onto **todos**
  (`reminderMinutes/reminderTime/notificationsEnabled`). Re-applying never wipes a manual reminder.
- One task reminder control only (the calendar button). It creates/removes the **Calendar event**,
  shows ✅ when the event exists, 🔔 when only the in-app fallback is saved, and prompts to connect
  when Calendar isn't linked. The earlier duplicate bell icon was removed.
- `notificationService.startMonitoring(tasks, cb, todos)` monitors both, but only as fallback;
  todos fire at `date/deadline @ reminderTime` minus `reminderMinutes`.
- Todo add form defaults the reminder to the todo's **date** at **09:00** (editable).
  Past reminder times are dropped with a warning instead of silently never firing.
- Per-todo picker now saves the reminder first, then adds the calendar event.
- Active todos show a 🔔 badge with the reminder time.

**Files:** `backend/models/Todo.js`, `backend/controllers/todoController.js`,
`backend/controllers/templateController.js`, `frontend/src/services/notificationService.js`,
`frontend/src/services/todoService.js`, `frontend/src/components/TodoList.jsx|.css`,
`frontend/src/pages/Dashboard.jsx`, `backend/test-reminders.js`.

### 7.4 Template editor layout fix

The Create/Edit Template modal pinned the name, import, and schedule-photo fields in a
non-scrolling `.modal-header`, so the task list was permanently squeezed to ~3 rows.

Final solution (single column, as originally designed):
- Name / import / photo moved **inside the scrollable body**.
- **Import rolls up:** choosing a template collapses the block into one compact line with
  `Import Tasks` and `×`; after importing it becomes `✓ N tasks imported from "X"` + `Import more`.
- **Schedule-photo import is a collapsible toggle**, collapsed by default.
- Modal is `92vh` (95vh on mobile) and the day header stays sticky so **+ Add Task** is reachable.

A two-column variant was tried and reverted — single column reads better for this form.

### 7.5 Missed removed from main tasks + icon fixes (commit `47a12a0`)
- Missed is **only** a quick-todo concept now. Task cards have no Missed button, badge,
  undo, or red styling. `onMarkMissed` prop chain removed from `Dashboard → DayCard → TaskItem`.
  `handleMarkTaskMissed` deleted. Backend `PUT /api/tasks/:id/missed` retained but unused.
- **Logo:** fixed `src="\logo.svg"` (backslash → broken URL) to `/logo.svg`.
- **Icons:** `.material-symbols-outlined` in `App.css` now declares `font-family`,
  ligature settings, and sizing explicitly (was relying on the CDN stylesheet alone).
  `index.html` gained `preconnect` hints + `display=swap`.

---

## 8. AI Template Builder — deep dive

### 8.1 Requirements it satisfies
Conversational creation of a weekly template: extract requirements → ask only what matters →
plan → validate deterministically → preview → explicit save. The LLM proposes; the backend
authorizes and validates; the user approves.

### 8.2 Architecture
```
TemplateAIBuilder.jsx (chat + preview)
        │  templateAIService.js
        ▼
routes/templateBuilder.js
        ▼
controllers/templateBuilderController.js  ← state machine + orchestration
        ├── utils/templateBuilderLLM.js   ← LLM + heuristic fallback
        ├── utils/templateValidation.js   ← deterministic validator
        ├── models/TemplateBuilderSession.js
        ├── models/TaskTemplate.js        ← existing persistence
        └── models/Category.js            ← ownership + name reuse
```

### 8.3 State machine
```
COLLECTING_REQUIREMENTS → CLARIFICATION_REQUIRED → READY_FOR_CONFIRMATION
→ GENERATING_DRAFT → VALIDATING_DRAFT → PREVIEW_READY
→ AWAITING_SAVE_CONFIRMATION → SAVING → SAVED
terminal: CANCELLED, ERROR
```
Transitions are declared in `TRANSITIONS` and enforced on the backend. Notably
`PREVIEW_READY → SAVED` is **not** allowed: saving must pass through confirmation.
`SAVED` and `CANCELLED` are terminal.

### 8.4 Requirement extraction
`templateBuilderLLM.extractRequirements()` calls the LLM with a merge-only JSON contract
(never invent durations/days/commitments). If the provider is unavailable, times out, or returns
malformed JSON, `heuristicExtract()` runs instead (regex + `utils/assistantParser.js`) and merges
into existing requirements rather than replacing them.

Extracted shape:
`{templateName, purpose, activities[{name, days[], durationMinutes, startTime, endTime, category}],
fixedCommitments[], restDays[], availability, breaks, categories[], reminders, calendar, quickTodos[]}`

### 8.5 Clarification
`completeness()` returns only material gaps (missing activities, missing days per activity,
missing duration, missing name). `clarificationQuestion()` produces one focused question.
The assistant always appends a "So far" summary so state is visible.

### 8.6 Planning & refinement
- `planDraft()` — LLM JSON plan; deterministic fallback produces one task per activity per day,
  honoring `restDays` and defaulting to Mon–Fri.
- `refineDraft()` — returns the full updated draft plus `changes[]`; heuristic fallback handles
  "move X to <day/evening>", duration bumps, and time changes. Unrelated tasks are preserved.

### 8.7 Deterministic validation (`validateDraft`)
**Errors (block save):** missing name; no tasks or todos; missing task name/category;
invalid day; negative/non-numeric `plannedTime`; `> 24h`; non-`HH:MM` times; end ≤ start
unless `endsNextDay`; invalid todo day/time.
**Warnings (don't block):** unknown category; duplicate name+day; 0 planned time;
non-standard reminder minutes; same-day time overlaps.

The LLM is never the save authority.

### 8.8 Save safety
- Requires status `PREVIEW_READY` or `AWAITING_SAVE_CONFIRMATION`.
- Re-validates at save time.
- Duplicate template name → `409` (rename or update instead).
- Idempotency key replay returns the original template (`idempotent: true`).
- Cache invalidated: `user:<id>:templates*`.
- **Saving never applies** the template; applying stays a separate action.

### 8.9 Frontend
`TemplateAIBuilder.jsx` adds three buttons beside the manual "+ New Template":
`✨ Create with AI`, `✨ Refine with AI` (selected template), `🕘 Resume`.
The modal has a chat thread (Enter to send), a typing indicator, and a live day-grouped preview
showing category, duration, time slot, and calendar marker. Errors/warnings are shown inline,
Save is disabled until valid, Discard confirms, and after saving an `Apply to week` action
appears that reuses the existing apply flow. Fully themed and mobile-responsive.

### 8.10 Session persistence & recovery
Session state lives in MongoDB (`TemplateBuilderSession`), TTL 7 days. Reopening the builder and
choosing Resume reloads messages, requirements, draft, and validation. `expectedVersion` guards
against stale concurrent updates (`409`).

### 8.11 Security
JWT + `protect` on every route; ownership is always derived from `req.user` (never the payload);
input length cap (2000 chars); message cap (100); no arbitrary LLM-driven DB queries; no
auto-execution of calendar or persistence actions.

---

## 9. Configuration & environment

### Backend (`backend/.env*`)
```
PORT=5000
NODE_ENV=development
MONGODB_URI=...
JWT_SECRET=...
FRONTEND_URL=http://localhost:3000
GOOGLE_CLIENT_ID= / GOOGLE_CLIENT_SECRET= / GOOGLE_REDIRECT_URI=
UPSTASH_REDIS_REST_URL= / UPSTASH_REDIS_REST_TOKEN=   (optional)
OPENROUTER_API_KEY= / SCHEDULE_VISION_MODEL=          (schedule-photo extraction)
ASSISTANT_API_KEY= / ASSISTANT_BASE_URL= / ASSISTANT_MODEL=
ASSISTANT_MAX_TURNS=8 / ASSISTANT_MAX_TOKENS / ASSISTANT_TEMPERATURE
ASSISTANT_REQUEST_TIMEOUT_MS=12000 / ASSISTANT_MEMORY_LIMIT=20
GMAIL_USER= / GMAIL_APP_PASSWORD=                     (verification email)
```

**Provider note:** the assistant and the template builder share one OpenAI-compatible endpoint.
Dev currently points at Groq (`https://api.groq.com/openai/v1`, `llama-3.3-70b-versatile`);
`.env.example` still shows OpenAI defaults.

### Frontend (`frontend/.env*`)
```
REACT_APP_API_URL=http://localhost:5000
REACT_APP_GOOGLE_CLIENT_ID=...
```

---

## 10. Local development

```bash
# backend
cd backend
npm install
npm run dev          # nodemon server.js  (loads .env.development if present)

# frontend
cd frontend
npm install
npm start            # http://localhost:3000
```

Both must run together. The backend has a DB gate that returns `503` with `retry:true` while
Mongo is unreachable, and the frontend retries transient failures automatically.

---

## 11. Testing

The repo has **no formal test framework**. Verification is done with plain Node scripts:

| Script | Covers |
|---|---|
| `backend/test-template-builder.js` | 11 checks: empty/invalid drafts, day/time rules, overnight spans, overlap-as-warning, unknown-category warning, valid draft, heuristic merge, completeness, state-machine gates, terminal states |
| `backend/test-reminders.js` | 5 checks: todo reminder defaults, forwarded reminder storage, `reminderTime` fallback, task notification defaults, forwarded task reminder |
| `backend/test-apply.js` | template application |
| `backend/test-create-task.js` | task creation |
| `backend/test-vision.js` / `test-gemini.js` | schedule-image extraction (provider calls) |

Run: `cd backend && node test-template-builder.js` → expects `11 checks passed.`
Frontend `npm run build` must succeed before committing (CRA treats lint errors as build errors).

**Recommended next step:** adopt Jest (frontend already ships `react-scripts test`) or Vitest + supertest
for real unit/integration coverage of validation, state transitions, and ownership checks.

---

## 12. Known risks & technical debt

1. **No rate limiting** on AI endpoints (inherited gap). Add `express-rate-limit` if abused.
2. **Single LLM attempt** — malformed JSON falls back to heuristics rather than retrying. Acceptable
   for now, but a single retry would improve quality.
3. **`express-validator` installed but unused** — validation is manual in controllers.
4. **Mitigations pending for the icon issue** — if icons still render as text after deploy, the
   environment is blocking `fonts.googleapis.com`; self-host the Material Symbols font in `public/`.
5. **Dead code retained:** `PUT /api/tasks/:id/missed`, `TodoAssistant.jsx` (no-op), and the
   `missed` fields on `Task` remain after the revert. Harmless; remove in a cleanup pass.
6. **Assistant conversation is one flat doc per user** — fine for chat, which is why the template
   builder uses its own session collection instead.
7. **Reminders depend on a connected Google Calendar for closed-app delivery.** Calendar is the
   primary channel (created server-side, fires via the Google Calendar app). Without it, only the
   in-app browser notifier remains, and that requires the tab to be open.
8. **Notification permission is required for the fallback** — if the browser denies it, only Google
   Calendar can deliver. There is still no server-side cron, push subscription, or email reminder.
9. **`Task.category` stores names, not IDs** — renaming a category does not cascade to existing tasks.
10. **Template AI edit mode** defaults to `updateExisting: false`, so refining an existing template
    saves a new one unless the caller passes `updateExisting: true`.
11. **Product analytics events** are stored as `events[]` on the session, not an analytics pipeline.

---

## 13. Commit history (recent, relevant)

| Commit | Summary |
|---|---|
| `7db81f4` | Calendar-first reminders: any template/task reminder creates a Google Calendar event; bell backed by calendar; skip in-app duplicate |
| `81fe134` | Forward template reminders to tasks/todos; persist quick-todo reminders; in-app todo + task reminder toggles; project document |
| `47a12a0` | Revert missed concept from main tasks; fix logo path; harden Material Symbols |
| `95e4df4` | Missed todos sink to bottom tray with re-remind; add AI template builder |
| `a90e823` | Stop page-flash on task toggle (optimistic patch, reload on failure) |
| `d6d207a` | Overnight template tasks (`endsNextDay`), next-day event dates on apply |
| `70ad358` | Calendar empty-range fix; normalize end>start; block bad template ranges |
| `2251fde` | Reminder persistence fixes, preview badges, unsaved indicator |
| `004927c` | Task time editor: slider, quick adjust, session add/delete, clickable progress |
| `1589447` | Quick-todos design; introduced the (now reverted) task-missed UI |

---

## 14. Roadmap / next steps

1. Rate-limit and retry the AI endpoints; log token usage per session.
2. Adopt a real test framework and cover validation + ownership + state transitions.
3. Self-host Material Symbols to remove the third-party font dependency.
4. Add a `createdVia: manual | ai` field to `TaskTemplate` for provenance.
5. Support "edit existing template" end-to-end in the builder UI (`updateExisting: true`).
6. Clean up dead missed-task code paths (UI removed; backend retained).
7. Cascade category renames to `Task`/`TaskTemplate` entries (or migrate to ObjectId refs).
8. Add email/push reminders independent of Google Calendar.

---

## 15. Quick reference — "where do I change X?"

| I want to… | Go to |
|---|---|
| Add/adjust a task card control | `frontend/src/components/TaskItem.jsx` (+ `.css`) |
| Change day grid or add-task form | `frontend/src/components/DayCard.jsx` |
| Change quick-todo behavior | `frontend/src/components/TodoList.jsx` + `backend/controllers/todoController.js` |
| Change template creation (manual) | `frontend/src/components/TemplateSetup.jsx` |
| Change AI template builder | `frontend/src/components/TemplateAIBuilder.jsx`, `backend/controllers/templateBuilderController.js` |
| Change validation rules | `backend/utils/templateValidation.js` |
| Change LLM prompts/fallbacks | `backend/utils/templateBuilderLLM.js` |
| Change the assistant chat | `backend/controllers/assistantController.js`, `frontend/src/components/AssistantPanel.jsx` |
| Change template apply / calendar sync | `backend/controllers/templateController.js` |
| Change theming | `frontend/src/pages/Dashboard.css` (`:root` + `[data-theme="dark"]`) |
| Change API base / auth headers | `frontend/src/services/api.js` |
| Change routes | `backend/server.js`, `frontend/src/App.jsx` |

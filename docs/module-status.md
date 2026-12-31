# easybiz — module status (as of 2026-12-31)

Snapshot of what's built vs. what's left across the modules. Keep this current when a module's state changes.

## Built & mature
| Module | State | Notable remaining work |
|---|---|---|
| **Platform core / kernel** | Done (M0–M9, F13/F14/F17/F21/F23 slices) | — |
| **HR** (`hr`) | Core done: employees, contracts/history, leave, grades/cadres, document kinds, compliance, policies, cases, ESS/MSS, reports | notifications UI, CSV/JSON export, server-side paging; minor leave edges; country/industry-tailored seeding |
| **Org tree** (`core.org`) | **Done (BE + FE)** — `/org-tree`: create/rename/reparent/kind/manager/members. Task #43 was stale; closed. | org-unit-scoped **Settings UI** (backend already accepts `org_unit` scope) |
| **Payroll** (`payroll`) | Done: engine, run lifecycle, LOP, loans, arrears, overpayment clawback, min-wage floor, multi-country statutory tax, payment-method override, golden payslips, payslip PDF | **contractors / non-employee payees + payables**; **benefits** (gratuity, group insurance, ESSI/PESSI); non-salaried tax regimes |
| **Production** (`production`, new) | Done: operations, production entries, rejections, worked/idle hours, team production (by org unit), team rejections; provides `ProductionProvider` | real **MES** (routing/bundles/WIP); real **device adaptors** |
| **Piecework** (`piecework`, pay) | Done: effective-dated rates, line splits, make-up pay, OT premium, idle pay, pay-on-accepted, teams=org-units (equal/hours-weighted), units of measure; provides `PieceworkProvider` | member-level team rejections, multi-line workers, rework rate |
| **Attendance** (`attendance`) | Done: device-capture **seam**, shifts, overtime approval, roster; provides `WorkedTimeProvider` | real **device adaptors** (ZKTeco/eSSL + poller); multi-step/delegated OT approval |
| **Reporting** (`core` reporting) | Done: renderer, dataset registry, doc templates, standard reports, builder | cross-dataset **joins**, multi-group-by/HAVING/computed cols, **charts**, scheduled/emailed reports, per-user private saved reports |
| **Notifications** (`core` F9) | Done: core + enhancements + live email (Resend) | real **SMS/WhatsApp/Slack** channels (framework/stub only), ASGI for SSE, i18n templates, schedule backfill |
| **Workflow** (`core`) | Done: engine + form-based admin | **visual node/canvas editor**; loops/escalation-timers; cross-step DAGs |
| **Timesheets** (`timesheets`) | Done (reference module) | — |

## Cross-cutting / deferred
- **PII-at-rest encryption** — salary / national_id / IBAN / account_number (Fernet). App-wide slice, deferred.
- **Feature flags** mechanism — deferred.
- **Module-rail nav** redesign — designed, deferred for a visual mockup.

## Not started (future modules)
- **Finance / accounting** (GL, journals) — needed for P&L / balance-sheet reports.
- HR satellites: **Recruitment/ATS, Performance, Benefits**.

## Dependency rules (verified, `tests/test_module_dependencies.py`)
Hard-requires edges: `payroll → hr`, `piecework → production`. A required module can't be disabled while a dependent is enabled; a dependent can't enable without its requirement. Optional consumers (payroll↔piecework/attendance) degrade gracefully when the provider is absent.

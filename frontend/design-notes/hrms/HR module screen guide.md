# HR module screen guide

Dec 11, 2026 · @Imran

## Overview

The HRMS design holds 24 screens for the Easybiz HR module, drawn with the Easybiz design system in the light theme, plus one dark variant of the leave inbox. 15 screens are version 1 and 9 are later. Every name, date and figure on the screens is sample data: 128 employees, six leave types, two work calendars.

## Navigation

HR is one menu group, split into sections, and the whole group depends on the person's HR permissions. Self-service sits in a separate area, because it is scoped to the person and not gated by permission.

| Area | Section | Items |
| --- | --- | --- |
| HR (admin) | People | Employees, Positions |
| HR (admin) | Leave | Leave inbox (badge 6) |
| HR (admin) | Lifecycle and compliance | Compliance |
| HR (admin) | Reports | Reports |
| HR (admin) | HR settings | Leave types, Work calendars, Checklist templates, Custom fields |
| My HR (every employee) | My HR | My profile, My leave, My checklist, Policies (badge 2) |
| My HR (managers) | My team | My team (badge 2) |

The admin sidebar ends with a Company block (Users, Roles, Modules) from the platform. An admin reaches My HR from a button in the top bar. My checklist and Policies are not separate screens yet: both jump to cards on My profile.

## Version 1 screens

| Screen | What it shows | Main actions |
| --- | --- | --- |
| Employees | Directory of 128 people with number, name, position, org unit, manager and status. Filters for status, org unit and position. Paged, 12 a page. | Add employee (table toolbar) |
| Add employee | The directory with the add form open in the side panel. Shows a "number is taken" error with a suggested fix. | Add employee, Cancel |
| Employee detail | Employment tab: contracts, a history timeline (hired, status changed, transferred, promoted) and an employment summary. Other tabs: Profile, Education and experience, Documents, Checklists, Leave, Cases. | Add contract, Edit, Terminate… |
| Terminate employee | Side panel with effective date and a note. Warns it can't be undone and starts an offboarding checklist. The button stays off until the employee's name is typed. | Terminate employee |
| Add contract | Side panel with kind (permanent, fixed term, contractor), start date, end date and hours per week. End date is required for fixed term. | Add contract |
| Education and experience | Education and work experience tables, each row with Edit and Remove…. Side panel adds a qualification. | Add education, Add experience |
| Positions | Code, title, grade, number of employees and active flag. Side panel edits a position; turning one off keeps current employees assigned. | Add position |
| Custom fields | Five fields with code, label, type, whether employees can edit, and how many profiles are filled. Side panel adds a field with choices; a field can't be removed once added. | Add custom field |
| Leave types | Six types with paid, approval, accrual, carry-over cap, max balance, negative balance and status. Side panel edits a type. | Add leave type |
| Work calendars | Two calendars with weekend days, holiday count and default, and the holiday list of the selected one. Side panel edits the calendar and its weekend. | Add calendar, Add holiday, Remove… |
| Accrual run | History of past runs by period, leave type, date, balances updated and who ran it. Side panel runs one for a leave type and period, and warns how many balances change. | Run accrual |
| Leave inbox | Pending requests for approvers. The side panel shows one request; a reason is required to reject. Includes an over-balance row, and the approver's own request has no approve button. | Approve, Reject… |
| Leave inbox, dark | The same screen in the dark theme. | Approve, Reject… |
| My leave | The employee's balances and requests. Side panel with a date picker to request leave. | Request leave |
| My profile | Read-only identity and employment details, and an edit panel limited to contact details, emergency contact and employee-editable custom fields. Also shows policies to acknowledge and a checklist. | Edit contact, Acknowledge |

## Later screens

These are designed but deferred from the first release: documents and expiry, policies, cases, checklists, the manager view and the reports.

| Screen | What it shows | Main actions |
| --- | --- | --- |
| Compliance, documents | Tabs for Documents (6), Policies (4) and Cases (2). Five documents expire within 30 days and one has expired. Also employees whose probation is ending. Documents hold dates only until file storage arrives. | Filter by kind and expiry window |
| Policies | Each policy with version, update date and how many people acknowledged it. A warning flags the new Code of conduct version, which still needs 87 acknowledgements. Side panel shows progress and who is outstanding. | Add policy, Edit policy, Send reminder |
| Cases | Each case with employee, kind, status and who opened it. The side panel shows notes under a Confidential warning. | Save notes, Close case… |
| Checklist templates | Templates for hire or termination with item counts. Below them, the ordered items of the selected template, each assigned to a role. Side panel adds an item. | Add template, Add item, Remove… |
| My team | Manager view with three summary cards (off today, waiting for you, off next week), a table of direct and indirect reports, and a Waiting for you list. Side panel shows a report's leave balances and upcoming leave, without contact details. | Approve, Reject… |
| Reports | Four tabs: Headcount (by status, org unit or position), Turnover (hires and exits by month for a date range, 7.0% exit rate), Tenure (average 3.2 years in four bands) and Leave use (entitled, approved and remaining days per leave type, for a chosen year). | Change grouping, date range or year |

## House style

Every screen follows the same rules, taken from the handover and the Easybiz design system.

- Add and edit forms open in a 340px side panel on the right, not a separate page.
- The primary Add button sits in the table toolbar, not the page header. The Easybiz page-header guidance puts it in the header, so one of the two needs to give.
- One primary button per view.
- An action that can't be undone is confirmed by typing the item's name (Terminate employee).
- Active and approved states use solid dark chips. There is no green; warnings are the only alert colour.
- Text is sentence case. Dates read "Mon 23 Nov" or "23 Nov 2026". Hours and days carry one decimal. Codes and numbers use the mono font.
- Tables page on the client, 12 rows a page.
- Leave types and custom fields come from configuration, not from the screens, so the sample ones stand in for whatever the config returns.

## Gaps and open questions

- **Sample data disagrees across screens.** The 14 Dec sick leave is pending in the Leave inbox and My team but approved in My leave. The Reports totals match each other but not the employee counts elsewhere.
- **Not designed:** a form to add or edit work experience, a read-only view of a terminated employee, and the Documents, Checklists, Leave and Cases tabs on the employee detail page.
- **Accrual assumptions:** the "run by" and "balances updated" columns are guesses at what the API returns. The period is a year, which fits yearly accrual only; a monthly leave type needs a month picker.
- **Reports** depend on `hr.report.read`, which the handover marks as not built yet.
- **Placeholder links:** My checklist and Policies in My HR point at cards on My profile.

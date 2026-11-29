# Easybiz Design System — captured reference

> Transcribed from the "Easybiz" design-system Canvas artifact
> (https://claude.ai/artifact/3XGY1AQZFRMhN3PTa53oMw) via screenshots. Values read off the
> rendered token tables (light + dark). This is the source for the Tailwind v4 `@theme`.

## Ethos & voice

> "Calm, dense screens for people who work in them all day." Two apps share this system:
> the **tenant shell** (a company's staff) and the **platform admin console** (Easybiz operators).
> Build screens as **tables, forms and one right-hand panel**. Clarity and density before decoration.

Content/voice rules (apply to all copy):
- Write short. One line where one line is enough. No second sentence explaining the first.
- Sentence case everywhere. UPPERCASE only in the `label` type style.
- Buttons are verbs: "Add user", "Create key", "Approve selected". End with an ellipsis when a confirmation follows: "Remove user…".
- Errors say what to do next: "globex is taken. Try globex-trading".
- Address the user as "you". Name other people by full name or email.
- No emoji. No exclamation marks.
- Hours always carry one decimal: `7.5`, `8.0`. Dates: "Mon 23 Nov"; with a year, "23 Nov 2026".
- Display text lives in the frontend. The API returns codes; never render a raw `label` from the menu.

## Colors — `Name | Light | Dark`

**Palette**
| Name | Light | Dark |
|---|---|---|
| canvas | #F5F6F8 | #0E1116 |
| muted | #5A6472 | #9AA5B4 |
| scrim | #14181F @45% | #000000 @60% |

**surface**
| Name | Light | Dark |
|---|---|---|
| surface | #FFFFFF | #151A21 |
| surface-subtle | #FAFBFC | #1A2029 |

**ink** (text)
| Name | Light | Dark |
|---|---|---|
| ink | #14181F | #E8ECF1 |
| ink-soft | #3B4452 | #C3CBD6 |

**line** (borders)
| Name | Light | Dark |
|---|---|---|
| line | #E3E6EB | #262D38 |
| line-strong | #C9CED6 | #3A4352 |

**accent** (brand blue — primary actions, selection)
| Name | Light | Dark |
|---|---|---|
| accent | #1F4FD8 | #7AA2FF |
| accent-ink | #1A3FA8 | #A9C3FF |
| accent-tint | #E6EDFF | #1C2A4D |
| accent-wash | #F0F4FF | #172038 |
| accent-line | #C9D6FB | #2C3F70 |

**on** (text on colored fills)
| Name | Light | Dark |
|---|---|---|
| on-accent | #FFFFFF | #151A21 |
| on-ink | #FFFFFF | #151A21 |

**warn** (amber/orange — the only "alert" hue; no dedicated success-green, "Approved" is neutral)
| Name | Light | Dark |
|---|---|---|
| warn | #B4380B | #F08A52 |
| warn-ink | #8A3A0B | #F5A678 |
| warn-deep | #6E2E08 | #F8C4A4 |
| warn-tint | #FFE9DC | #40240F |

> VERIFY: a possible color group *below* `warn` (focus-ring / selection?) was not captured — confirm there isn't a 7th group. Palette is intentionally restrained: neutrals + accent(blue) + warn(amber).

## Typography

Families: **Inter** (UI) and **IBM Plex Mono** (data/numbers/codes). Sizes in px; base body 13.5 (dense).

**Text — Inter**
| Name | Size | Weight / note |
|---|---|---|
| page-title | 22 | bold |
| panel-title | 17 | bold |
| section-title | 14.5 | semibold |
| body | 13.5 | regular (default) |
| body-strong | 13.5 | bold |
| small | 12 | |
| label | 11 | bold, **UPPERCASE** |
| figure | 40 | big display number |

**Data — IBM Plex Mono**
| Name | Size | Note |
|---|---|---|
| data | 12.5 | tabular data |
| data-number | 13.5 | numbers in tables |
| key | 11 | codes (permission codes, key prefixes) |

## Spacing (4px base)
| Token | px |
|---|---|
| space-1 | 4 |
| space-2 | 8 |
| space-3 | 12 |
| space-4 | 16 |
| space-5 | 20 |
| space-6 | 24 |
| space-7 | 28 |

## Corner radius
| Token | px |
|---|---|
| radius-sm | 4 |
| radius-md | 6 |
| radius-lg | 8 |
| radius-xl | 10 |

## Shadows (minimal — only two)
| Token | Value (x y blur, opacity) |
|---|---|
| shadow-toast | 0 6px 20px @ 25% |
| shadow-overlay | 0 12px 32px @ 14% |

## Size (layout skeleton)
| Token | px | Use |
|---|---|---|
| control-sm | 28 | small control height |
| control-md | 32 | default control height |
| control-lg | 36 | large control height |
| row-min | 32 | table row min height (dense) |
| sidebar-width | 232 | expanded left nav |
| rail-width | 56 | collapsed left nav (icon rail) |
| panel-width | 340 | right-hand detail/side panel |

## Components (inventory + anatomy)

Alphabetical in the artifact; previews observed in dark theme. Keyboard-first throughout (buttons & nav
show `Kbd` shortcut chips). All visuals come from the tokens above.

| Component | Notes / variants observed |
|---|---|
| **Alert** | Inline banner. Info (accent border + `accent-wash`) and Warn (bold title + body line, `warn-tint`). |
| **Button** | Variants: primary (accent), secondary/neutral, ghost; optional trailing `Kbd` shortcut; heights = control-sm/md/lg. |
| **Calendar** | Date + **week-range** picker; quick-range chips: Today / This week / Last week. |
| **Choice** | Single-select (radio/segmented). *(preview lazy — confirm anatomy on build)* |
| **CommandPalette** | ⌘K overlay; sections **ACTIONS** / **GO TO**; items w/ shortcut chips; footer "↑↓ move · Enter run · Esc close". |
| **DataTable** | Dense table (row-min 32); selectable rows → bulk actions. |
| **DetailList** | Right-panel content: `figure` + key/value rows; supports a permission **diff** (`+ added` / `− removed`, mono, strikethrough on remove). |
| **Dialog** | Centered modal; header + `×`; body fields; footer Cancel `Esc` / Primary `Ctrl Enter`. Uses shadow-overlay + scrim. |
| **EmptyState** | Empty-content placeholder. |
| **Field** | Label + control + help (muted) or error (warn, actionable copy). |
| **FilterBar** | Row of filter chips (e.g. "Tenant: All", "Last 7 days"). |
| **Kbd** | Keycap chip: `Esc`, `Ctrl Enter`, `Ctrl K`, `A`, `G R`, `N`, `?`. |
| **MultiSelect** | Checkbox list + "n of m selected" + Clear. |
| **NotificationPanel** | Notifications list (right panel / overlay). *(invented feature — sample data)* |
| **PageHeader** | Breadcrumb ("Company / Users") + title + count + primary action (w/ shortcut, e.g. "Add user `N`"). |
| **Pagination** | "N events today" + **Newer / Older** (keyset — matches backend cursor paging, not page numbers). |
| **PasswordField** | Input + Show/Hide; "Caps Lock is on" warning; new-password **rule checklist** (✓ met / ○ unmet). *(rules are a placeholder)* |
| **PermissionMatrix** | Grouped checkbox grid; columns = actions (VIEW/CREATE/SUBMIT/APPROVE); rows = resources with mono permission codes. |
| **SidePanel** | Right slide-over (panel-width 340). Seen as a destructive confirm: warn box + "Type <slug> to confirm" + Cancel `Esc` / Delete. |
| **Sidebar** | Grouped nav (section `label`s like TIMESHEETS / COMPANY; items = icon + text + shortcut `G T` + optional badge count; active = `accent-wash`). Collapses to a 56px icon rail (with notification dot). |
| **Skeleton** | Shimmer loading placeholders (rows/blocks). |
| **StatusChip** | Status pills — Draft (dashed/muted), Submitted (accent), Approved (neutral), Rejected (warn), Primary (neutral). Maps to timesheet EntryStatus. |
| **Stepper** | Wizard: numbered steps (active highlighted) + progress bar; per-step provisioning status (Done / Running / Waiting). |
| **Tabs** | Underline tabs with counts ("All 5", "Active 3", "Suspended 1", "Provisioning 1"). |
| **TagInput** | Chip/token combobox w/ autocomplete dropdown; help "Type to search. Enter adds, Backspace removes the last one." |
| **TextArea** | Multiline + char counter (n / max) + error state. (e.g. "Reason for rejecting" — *reject-reason is invented*.) |
| **TimeGrid** | Weekly time-entry grid (Timesheets). *(preview lazy — confirm on build)* |
| **Toast** | Transient notification (uses shadow-toast). |
| **TopBar** | Global search ("Search or jump to…" `Ctrl K`) + "Shortcuts `?`" + notification bell (badge) + user avatar (initials, e.g. "SM"). |

> Possibly a few components were skipped by capture glitches between PermissionMatrix→SidePanel (candidates: Radio, Select, SegmentedControl, Spinner, Tooltip, Avatar) — confirm against the artifact when building `packages/ui`.

## Assets — Icons
SVG icon set (small, ~240–350 B each): `clock.svg`, `check.svg`, `folder.svg`, `users.svg`, `shield.svg`, … (more below in the Assets > Icons table). Icons are monochrome, sized to the control/row scale.

---

## Mapping to backend (for the engineer)
- **StatusChip** ↔ `EntryStatus` (draft/submitted/approved/rejected).
- **PermissionMatrix** ↔ `/api/core/permissions` (grouped by module) + role edit.
- **Pagination (Newer/Older)** ↔ keyset cursor paging (`next_cursor`).
- **Sidebar** ↔ `/api/auth/me` `menu` (frontend owns label/icon/shortcut; server owns what's navigable).
- **key / data-number** mono styles ↔ permission codes, API-key prefixes, hours.
- **SidePanel typed-confirm** ↔ platform delete-tenant (`confirm_slug`).
- **Invented (sample only, no backend):** NotificationPanel/notifications, reject `reason` (TextArea), operator roles, policy "When", settings fields, org tree, most permission codes. **Placeholders:** password rules (PasswordField), Timesheets max hours.

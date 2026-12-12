# Shared UI building blocks

Client screens (admin, agent and account portals) reuse the pieces below instead of keeping
local copies. Before writing a helper in a screen folder, check this list; if a copy differs only
slightly, add a prop to the shared piece instead of forking it. The AI chat's GenUI views
(`src/components/genui/blocks/`, `docs/AI-GENUI.md`) wrap these same pieces: a component that a
block needs is moved out of the route's `_components/` first (no copy, no re-export shim).

## Shared pieces

| Piece | Path | Responsibility |
|---|---|---|
| `apiJson`, `ApiError`, `errorMessage`, `apiErrorMessage` | `src/lib/core/api-client.ts` | Typed JSON fetch for client screens (JSON header, `{ error }` → `ApiError`, optional fallback message), the "message of a caught error" helper, and `apiErrorMessage(e, networkText)` for flows that show their own text when the request got no response. |
| `slugify` | `src/lib/core/format.ts` | URL slug rule shared by client forms and server code (`listing-fields.ts` re-exports it). |
| `ALL_FILTER`, `NO_SELECTION`, `toNumberOrNull`, `toIntOrNull`, `selectionOrNull`, `toInputText`, `splitList` | `src/lib/core/format.ts` | Sentinels and parsers for controlled form inputs (string state ↔ API payload; `splitList` = trimmed non-empty items of a comma / newline list). |
| `formatSen`, `formatPeriod` | `src/lib/core/format.ts` | Credit amounts held in sen ("RM 12.50"); market periods "2025-03" → "Mar 2025" / "Mar 25". |
| `formatCredits`, `formatTokens`, `formatTokenCount`, `formatUsd` | `src/lib/core/format.ts` | AI usage: credits ("8 sen" / "RM 1.20"), compact tokens ("12.4K"), full token counts, provider cost ("$0.0041") — dock and Assistants page. |
| `PROPERTY_STATUS_BADGE`, `AGENT_LISTING_STATUS_BADGE`, `ENQUIRY_STATUS_BADGE`, `ENQUIRY_TYPE_BADGE`, `VIEWING_STATUS_BADGE`, `LEAD_STATUS_BADGE`, `CREDIT_REASON_BADGE`, `COPILOT_STATUS_BADGE`, `AI_ACTION_STATUS_BADGE` | `src/lib/core/status-badges.ts` | Badge classes per domain status, identical in every portal and in the AI chat's record lists. |
| `FormField`, `FormSectionTitle`, `FormErrorBanner` | `src/components/admin/form-field.tsx` | Labelled field, section heading and error banner for admin create / edit dialogs. |
| `TablePagination`, `PagePager` | `src/components/admin/table-pagination.tsx` | State-driven pager footers ("Showing x to y of n" table footer; compact "Page p of t"). URL-driven public lists keep using `components/shared/pagination.tsx`. |
| `TableLoadingOverlay` | `src/components/admin/table-loading-overlay.tsx` | Spinner overlay while a table page reloads. |
| `FilterSelect`, `labelOptions`, `valueOptions` | `src/components/admin/filter-select.tsx` | Toolbar filter dropdown with the leading "All …" option. |
| `ToolbarSearch` | `src/components/admin/toolbar-search.tsx` | Toolbar search box with a magnifier icon. |
| `ConfirmDialog` | `src/components/shared/confirm-dialog.tsx` | Every confirmation dialog (delete, reject, suspend, cancel, role change); `pending` keeps it open with a spinner for async confirms, `trigger` for self-opening dialogs, `children` for extra inputs. |
| `useDebouncedValue` | `src/hooks/use-debounced-value.ts` | Debounced copy of a search / filter input (350 ms). |
| `useDockBottomOffset` | `src/hooks/use-dock-bottom-offset.ts` | Ref for a fixed bottom bar: its height goes to `--dock-bottom-offset` so the AI dock launcher stays above it (compare bars). |
| `usePagedList` | `src/hooks/use-paged-list.ts` | Server-paginated admin list: items / total / page / loading, reload page 1 when filters change. |
| `useConfirmDelete` | `src/hooks/use-confirm-delete.ts` | Delete-with-confirmation flow (target row, pending flag, DELETE + toasts). |
| `useContentManager` | `src/hooks/use-content-manager.ts` | Blog / news managers: client-paged list with debounced search and status / category filters, row PATCH / DELETE, and the create / edit form whose slug follows the title. |
| `StatusTabs` | `src/components/shared/status-tabs.tsx` | Pill tab bar filtering a list by status with "(n)" counts (agent listings / enquiries / viewings, admin enquiries / users / agents); `children` adds extra pills. |
| `PortalSidebar`, `PortalNav`, `isPortalLinkActive`, `activePortalLabel` | `src/components/shared/portal-sidebar.tsx` | Side menu card of the member area (`components/account/account-shell.tsx`) and the Agent Hub (`components/agent/agent-shell.tsx`): person header (name, subtitle, pill, optional bell), folding link groups with counts, View site / Sign out, fold-to-icons on desktop; `PortalNav` alone in the Agent Hub phone menu. Frame constants in `portal-frame.ts` (`PORTAL_FRAME_ATTR`, `PORTAL_SIDEBAR_PLACEMENT`, `PORTAL_CONTENT_MIN_HEIGHT`): menu sticks where it starts, never taller than the window, page keeps the scrollbar space. The admin console keeps its own full-height shell. |
| `EnquiryStatusActions`, `EnquiryThread` | `src/components/shared/enquiry-thread.tsx` | Status buttons and staff-side conversation of an enquiry (agent inbox, admin enquiries). |
| `AI_PIPELINE_STEPS` | `src/components/shared/page-guide.tsx` | Stage labels of the AI pipeline mini-map in `PageGuide` (sources, copilots, workflows, approvals). |
| `COMPARE_KEY`, `MAX_COMPARE` | `src/components/property/property-card.tsx` | Comparison list storage key and size, shared by the card, compare bar and compare page. |
| `AreaSelect` | `src/components/admin/area-select.tsx` | "No area / Name (State)" select of the project, property and transaction dialogs. |
| `toPropertyCardData`, `SliderField`, `TransactionTable`, `MedianPsfTrendChart`, `CHART_TOOLTIP_STYLE`, `compactAxisNumber`, `CategoryChips`, `searchParamValue` | `src/components/public/` | Public-site pieces: Prisma row → `PropertyCard` data, calculator sliders, area / project transaction table and trend chart, chart tooltip style, blog / news category chips, first value of a page search param. |
| `MapCard`, `MapLegend`, `MARKER_KIND_STYLE`, amenity markers | `src/components/map/` | Map island card, legend and marker colours shared by area, project and property pages. |
| `LoanCalculator`, `AmortDonut`, loan maths (`monthlyInstalment`, `yearlySchedule`, stamp duty / legal fees, `LoanInputs`, `DEFAULT_LOAN_INPUTS`, `LOAN_RANGES`, `loanStartValues`), `LOAN_CALCULATOR_TEXT` | `src/components/finance/` | Home-loan calculator (moved from `home-loan/_components`): home-loan, banking, investment and property pages, and the chat's `bank-rates` / `loan-calculator` blocks. Optional props `initial`, `compact` (container-query layout), `text` (en / zh / ms), `idPrefix`, `onInputsChange`; defaults = the page. |
| `CompareTable` (`compact`), `buildCompareRows`, compare types / helpers (`CompareItem`, `PickerItem`, `bestIndexes`, `sharedFacilities`, `monthlyRepayment`) | `src/components/property/compare/` | Listing comparison table of `/compare` and the chat's `listing-compare` block. |
| `AreaTable`, `AREA_TABLE_LABELS`; `formatChangeVsYearAgo`, `CHANGE_VS_YEAR_AGO_NOTE` | `src/components/public/area-table.tsx`, `market-change.ts` | Area statistics table of `/market-intelligence` (optional columns, labels, initial sort, links, note) and the chat's `area-compare` block; year-on-year change text. |

Already shared before this pass and reused as-is: `EmptyState`, `StatCard`, `PageGuide`,
`SelectWithCustom`, `NotificationsPanel`, URL `Pagination` (`src/components/shared/`), and the
formatters in `src/lib/core/format.ts`.

## Duplicates found and replaced

| Duplicate | Where (files) | Shared replacement |
|---|---|---|
| `apiJson` fetch helper (10 identical copies + 1 variant with `ApiError.kind`) | approvals-manager, blog-types, copilots agents-types, credits-manager, logs-viewer, news-manager, settings-editor, sources-manager, workflows-types, account-credits-client; ai-provider-types (variant) | `apiJson` / `ApiError` in `lib/api-client.ts` |
| Raw `fetch` + `json.error \|\| "…"` throw blocks (list load, save, patch, reject) | areas, projects, properties, transactions, market-data managers | `apiJson(url, init, fallbackError)` |
| `e instanceof Error ? e.message : "…"` (all copies; `errorMessage` now has 48 call sites) | 23 admin / agent / account files and hooks | `errorMessage(e, "…")` |
| `Field` + `SectionTitle` form helpers | area-form-dialog, project-form-dialog, property-form-dialog, transaction-form-dialog, market-data dialogs (Field only) | `FormField`, `FormSectionTitle` |
| Form error banner markup (5) | same five form dialogs | `FormErrorBanner` |
| `toNum` / `toIntOrNull` / `sel` / `NONE` | areas-types, projects-types, properties-types, transactions-types, market-data-types | `toNumberOrNull`, `toIntOrNull`, `selectionOrNull`, `NO_SELECTION` |
| Slug helpers (`autoSlug`, `slugify` ×2, `listing-fields.slugify`) | areas-types, blog-types, news-manager, lib/listing-fields | `slugify` in `lib/format.ts` |
| "Showing x to y of n" pagination footer (5) | PropertiesPagination, TransactionsPagination, MarketDataPagination, inline in areas & projects managers | `TablePagination` |
| "Page p of t" Prev / Next pager (3) | blog-manager, news-manager, logs-viewer | `PagePager` |
| Table loading overlay (5) | areas-, projects-, properties-, transactions-, market-data-table | `TableLoadingOverlay` |
| Delete / confirm AlertDialogs (16) | area/project/transaction/blog/workflow `*-delete-dialog.tsx`, property-moderation-dialogs (delete + reject), MarketDataDeleteDialog, news-manager, users-manager (suspend + role), agent listings-manager, account my-viewings, search-row, alert-row, ai-provider api-key-field | `ConfirmDialog` (+ `useConfirmDelete` in the five CRUD managers) |
| "ALL" filter `Select` blocks (15) | areas-, projects- (2), properties- (3), transactions- (2), market-data-, blog-toolbar (2), news-manager (2), logs-viewer, approvals-manager | `FilterSelect` |
| Search box with icon (3) | areas-, projects-, properties-toolbar | `ToolbarSearch` |
| Debounce `setTimeout` effects (6) | areas, projects, properties, market-data (2), logs-viewer | `useDebouncedValue` |
| List-fetch state + first-run effect, confirm-delete flow (5 each) | areas, projects, properties, transactions, market-data managers | `usePagedList`, `useConfirmDelete` |
| Badge maps (16 local copies) | enquiry status: admin dashboard, admin enquiries, agent dashboard, agent enquiries-inbox, account my-enquiries; enquiry type: admin enquiries, agent enquiries-inbox; viewing status: account my-viewings, agent appointments; agent listing status: agent listings-manager, agent performance; admin property status: properties-types, projects-types, admin dashboard; credit reason: admin credits, account credits | `lib/status-badges.ts` |

### Differences kept as props / overrides

- `ConfirmDialog`: `titleClassName="font-serif"` (blog, workflow, news, api-key), `confirmLabel` / `cancelLabel` (Reject listing, Suspend, Apply, Cancel viewing / Keep request, Remove key), `destructive={false}` (role change), `pending` (async deletes that stay open), `pendingLabel="Deleting..."` (saved searches, price alerts), `confirmDisabled` (reject without a reason), `trigger` (self-opening dialogs), `children` (reason textarea, role select).
- `FilterSelect`: `triggerClassName` keeps each toolbar's widths / heights, `disabled` for the logs level filter in security mode.
- Admin dashboard keeps enquiry type `REPORT` muted via `{ ...ENQUIRY_TYPE_BADGE, REPORT: … }` (the inbox shows it red).

## Not consolidated (and why)

- **Public-site fetch flows** in contact-form, register-form and save-area-button keep raw `fetch` (status-specific texts); they could use `apiJson` + `apiErrorMessage`. File uploads (`FormData`) must keep raw `fetch` (no JSON header).
- **Leads status tabs** (bronze pills with a count bubble) look different from `StatusTabs`.
- **Inline label + input pairs** (`grid gap-1.5` + `Label htmlFor`) in news, sources, blog-post, workflow, copilot, credits, leads, api-keys dialogs — different label styling from `FormField`; migrating would change the look.
- **Leads delete** (`Dialog` + `Button variant="destructive"`), **danger zone** (typed confirmation) and **admin agents** (custom fixed overlays) — different look / behaviour from `ConfirmDialog`.
- **Remaining unique badge maps** (blog, news, sources, approvals, workflow runs, copilots, logs, leads, market-data scope, credit orders, admin agents, agent-application) — one owner each, nothing to share.
- **Agent dashboard viewings** use `ENQUIRY_STATUS_BADGE` (+ SCHEDULED override) for appointment statuses, as before; `VIEWING_STATUS_BADGE` would be more correct but changes the look.
- Search inputs in credits and ai-permissions use a different icon offset (`top-2.5`).

## Server-side duplicates (resolved)

Consolidated in the server sweep (details in `docs/CODE-QUALITY.md`, "Server partition"):

- `num()` / `int()` / `str()` copies in the admin area, project, transaction and market-data routes and the AI executors' `vNum` / `vInt` / `vStr` → `numberOrNull` / `intOrNull` / `textOrNull` in `lib/listing-fields.ts`.
- Local `slugify` copies (areas, projects routes; copilots research; `contentSlug`) → `slugify` from `lib/format.ts` (re-exported by `listing-fields`).
- Unique-slug loops → `uniqueSlug(base, fallback, isTaken)` with `uniquePropertySlug`, `uniqueProjectSlug`, `uniqueAreaSlug` (listing-fields) and `uniqueContentSlug` (services/content) built on it.
- Status / scope lists → `BLOG_STATUSES`, `NEWS_STATUSES`, `NEWS_CATEGORIES` (services/content), `LEAD_STATUSES` (services/leads), `APPROVAL_STATUSES` / `APPROVAL_TYPES` (lib/approvals), `MARKET_STAT_SCOPES` (listing-fields). The client copies in blog-types / news-manager still mirror the server lists (client code cannot import server modules that touch the DB).

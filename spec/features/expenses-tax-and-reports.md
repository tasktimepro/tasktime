# Expenses, Tax, And Reports

## Behavior

- Expenses carry amount/currency, date/due/payment state, optional client/project/category/supplier/tax/invoice relationships, and conversion snapshots where applicable.
- Recurrences deterministically create/manage expected expense occurrences and can pause/resume.
- Tax-return periods group explicit claimed/filed/paid states.
- Reports aggregate canonical time, billed/unbilled work, invoices/payments, expenses, and tax data under shared filters.
- Pro Reports organize the 10 canonical URL `?section=` routes under 7 top-level tabs (`Overview`, `Monthly`, `Invoices` [`Issued Register` | `Outstanding & Aging`], `Expenses`, `Time` [`Hours Worked` | `To Invoice`], `Tax`, `Client Reports` [`Client Statement` | `Work Summary`]) while preserving every legacy `?section=` deep link. `Overview` presents four executive KPI cards with period-over-period comparisons, a multi-month Cashflow & Profit chart (`Paid`/`Issued` basis and `6M`/`12M` lookback for single-month selections, failing closed to a neutral notice whenever multiple unconvertible currencies exist), a stacked Billable vs Non-Billable Hours trend chart, ranked horizontal share bars (`Clients`, `Projects`, `Expenses`), a compact financial snapshot strip, and a unified Export menu. Sub-tabs provide active filter chips, compact tabular views, an Aging distribution bar, and an Output vs Input VAT comparison bar.
- Free `/reports` Overview remains strictly current-month local active-document totals (no archive loading, FX conversion, custom filters, or exports) with a lightweight local daily-activity bar summary and matching 7-tab Pro preview navigation.
- Project and Client dashboard `Profitability` tabs follow the same `reports.access` entitlement: Pro users (and builds with `advancedReportsEnforcement` disabled) see multi-month profitability KPIs, FX-guarded cashflow/hours trends, and ranked task/project breakdowns alongside `MetricsDisplay` (`Time Analytics`), while Free users retain free `Time Analytics` and see a compact Pro preview card without running profitability calculations or FX fetches.
- The main Expenses overview adds period paid-spend, estimated monthly recurring
  commitments, existing upcoming-occurrence totals, category shares, monthly
  history, and recorded activity as read-only projections of active and archived
  records. Metric scopes and responsive ordering follow
  [Expenses overview](../designs/billing-and-finance.md#expenses-overview).
  Existing expense rows, tabs, filters, status buckets, and mutation paths remain
  unchanged. History failures expose retry rather than a complete-looking total;
  nested archived-record changes refresh these projections.
- Billable hours, utilization, work summaries, and uninvoiced time require a
  billable task in a non-personal project with its matching existing client.
  Browser reports and agent report/export results share this read-only rule.
  Internal/standalone work stays in actual tracked totals; saved task preferences,
  time entries, and finalized invoice snapshots are not rewritten.
- Uninvoiced hours use canonical eligibility, including legacy rate markers and
  exact finalized-invoice evidence. Browser history loading includes legacy
  source periods before the visible report filter is applied, so a narrow
  report or task move cannot reopen part of a previously billed merged task.
- CSV, PDF, ZIP, and accountant outputs use the same filter and calculation semantics as the visible report.
- Paid cross-currency expense creation and payment-sensitive updates prepare and validate their payment snapshot before the expense mutation is committed. Recurrence generation advances its cursor only after every due occurrence was created successfully.
- Billed or tax-claimed expenses are protected records: both browser and agent deletion paths reject them until the invoice or tax-return relationship is explicitly reversed.
- Canceling an eligible invoice returns only expenses still claimed by that invoice to unbilled state. Expense payment, tax claim/period, recurrence, receipt, supplier, original currency, and conversion evidence remain unchanged.
- Canceled invoices remain available in invoice-register audit rows but contribute zero to revenue, payment, output-tax, profit, receivables, aging, statements, and project allocation totals across the UI, CSV, PDF, ZIP/accountant pack, and agent reports.

## Edge cases

- Date boundaries, unpaid/paid/canceled transitions, recurrence catch-up and retry, duplicate active/archive identity, protected deletion, multiple currencies, unavailable conversion rates, archived data, tax claim retention after invoice cancellation, canceled audit rows versus financial scopes, and rounding precedence.

## Evidence

Expense/tax domain and hook tests, recurrence integration flows, report calculation/date/CSV/PDF/pack tests, invoice-payment workflows, and report/expense Playwright tests.

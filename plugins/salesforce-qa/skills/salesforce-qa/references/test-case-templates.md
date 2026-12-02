# Test Case Templates and Worked Examples

Use these examples to calibrate quality. They show what "excellent" looks like: a concrete persona, setup another tester
can reproduce, real data values, observable results, and the security/negative angle included rather than added later.

## Contents
1. [What separates a good test case from a weak one](#1-what-separates-a-good-test-case-from-a-weak-one)
2. [Security: FLS across channels](#2-security-fls-across-channels)
3. [Security: record access (OWD + sharing rule)](#3-security-record-access)
4. [Validation rule with boundaries and bypass](#4-validation-rule-with-boundaries-and-bypass)
5. [Record-triggered Flow incl. bulk and fault path](#5-record-triggered-flow)
6. [Sales Cloud: lead conversion](#6-sales-cloud-lead-conversion)
7. [Service Cloud: milestone target with business hours](#7-service-cloud-milestone-target)
8. [CPQ: slab discount schedule boundaries](#8-cpq-slab-discount-schedule)
9. [Permission matrix example](#9-permission-matrix-example)
10. [Defect report example](#10-defect-report-example)
11. [UAT script example](#11-uat-script-example)
12. [Regression suite structure](#12-regression-suite-structure)

---

## 1. What separates a good test case from a weak one

| Weak | Strong |
|---|---|
| "Verify user can see the field" | "Sales Rep (Profile: Sales User; PSG: Sales_Core) sees Margin__c as read-only on Opportunity record page" |
| Persona: "User" / tested as admin | Persona with profile + PS/PSG + role, and a dedicated test user |
| Test data: "valid data" | "Amount = 50,000.00; Discount__c = 20 (threshold); Close Date = today + 30" |
| Expected: "Works correctly" | "Record saves; Approval_Status__c = 'Pending'; approval request appears in Sales Manager's Items to Approve" |
| Only the happy path | Positive, negative, boundary (−1 / = / +1), denied persona, API/bulk channel |
| One giant case with 25 steps | Atomic cases that each prove one thing, chained by preconditions |

## 2. Security: FLS across channels

Feature: `Opportunity.Margin__c` must be hidden from Sales Reps and read-only for Sales Managers.

| ID | Title | Preconditions | Persona | Steps | Test Data | Expected Result | Priority | Type |
|---|---|---|---|---|---|---|---|---|
| SEC-001 | Sales Rep cannot see Margin__c on Opportunity record page | Opp "QA-FLS-01" owned by Sales Rep with Margin__c = 32.5; Margin__c is on the Sales layout | Sales Rep (Profile: Sales User; PSG: Sales_Core) | 1. Log in as qa.rep<br>2. Open Opp QA-FLS-01 | Opp QA-FLS-01 | Margin__c is not displayed anywhere on the page, including in the Details tab and highlights panel | P1 | Security |
| SEC-002 | Sales Rep cannot add or see Margin__c in list views | SEC-001 setup; public list view "All Opps – Margin" includes the Margin__c column | Sales Rep | 1. Open the Opportunities tab<br>2. Select the "All Opps – Margin" list view<br>3. Open "Select Fields to Display" | — | The Margin__c column is not shown. Margin__c is not offered in the field picker | P1 | Security |
| SEC-003 | Sales Rep cannot report on Margin__c | A report "Opp Margins" built by an admin includes Margin__c as a column, plus a filter "Margin__c > 30", in a folder the rep can access | Sales Rep | 1. Run report "Opp Margins"<br>2. Edit → search fields for "Margin" | — | The report runs without the Margin__c column. Margin__c is not available in the field list. **Record exactly how the filter behaves.** If the filter is still applied, the rep can infer "these opps have margin > 30%", which is an information leak. Treat that as a defect unless accepted, and confirm the platform behaviour in your org | P1 | Security |
| SEC-004 | Sales Rep cannot query or update Margin__c via API | Rep's user has API Enabled. Authenticated as qa.rep via the CLI | Sales Rep | 1. `sf data query -q "SELECT Id, Margin__c FROM Opportunity WHERE Name='QA-FLS-01'" -o qa-rep`<br>2. Attempt update of Margin__c = 10 via `sf data update record` | — | 1. The query fails with a no-access / invalid field error for Margin__c (record exact message)<br>2. The update fails, and the value stays 32.5 (verify as admin) | P1 | Security |
| SEC-005 | Global search does not reveal Margin__c | Margin__c is included in search results layout | Sales Rep | 1. Search "QA-FLS-01" | — | The record appears (rep has access), but the Margin__c column is not shown in the results | P2 | Security |
| SEC-006 | Sales Manager sees Margin__c read-only | Same opp; manager is in the rep's role hierarchy | Sales Manager (Profile: Sales User; PSG: Sales_Manager) | 1. Open QA-FLS-01<br>2. Try inline edit on Margin__c<br>3. Attempt API update | Margin__c = 40 | Field visible = 32.5. No inline-edit pencil. API update rejected | P1 | Security |
| SEC-007 | Margin__c not exposed via formula or flow | Formula `Margin_Band__c` references Margin__c; screen flow "Opp Quick Update" shows opp fields | Sales Rep | 1. Open QA-FLS-01 → check Margin_Band__c<br>2. Run "Opp Quick Update" | — | Margin_Band__c is hidden from reps too (or shows no derived value), and the flow does not display or set Margin__c. **If visible → defect: indirect exposure** | P1 | Security |

## 3. Security: record access

OWD Opportunity = Private. A criteria-based sharing rule shares opportunities with `Region__c = 'EMEA'` to the "EMEA Sales" group (Read Only).

| ID | Title | Preconditions | Persona | Steps | Test Data | Expected Result | Priority | Type |
|---|---|---|---|---|---|---|---|---|
| SHR-001 | Rep cannot access peer's non-EMEA opp | Opp "QA-SHR-APAC" owned by Rep B (peer role), Region__c = APAC | Rep A (EMEA Sales group member) | 1. Open the opp via its direct URL<br>2. Search for the name<br>3. Run the "All Opportunities" report | — | 1. "Insufficient privileges" or record unavailable<br>2. Not found<br>3. Not in results | P1 | Security |
| SHR-002 | Rep gains read access when opp becomes EMEA | Same opp | Rep A | 1. As admin, set Region__c = EMEA<br>2. As Rep A, open the opp<br>3. Try to edit | — | 2. The opp is visible (read)<br>3. The Edit button is unavailable or the save fails (Read Only share) | P1 | Security |
| SHR-003 | Access is removed when criteria no longer match | After SHR-002 | Rep A | 1. As admin, set Region__c = APAC<br>2. As Rep A, refresh | — | Access is removed (allow for sharing recalculation) | P2 | Security |

## 4. Validation rule with boundaries and bypass

Rule: Opportunity `Discount__c` > 20 requires `Discount_Reason__c`. Integration users bypass the rule via the custom permission `Bypass_VR`.

| ID | Title | Preconditions | Persona | Steps | Test Data | Expected Result | Priority | Type |
|---|---|---|---|---|---|---|---|---|
| VR-001 | Discount 20 (at threshold) saves without reason | Open opp owned by the rep | Sales Rep | 1. Edit opp<br>2. Set the data<br>3. Save | Discount__c = 20; Reason blank | Saves | P1 | Boundary |
| VR-002 | Discount 20.01 without reason is blocked | Same | Sales Rep | Same | Discount__c = 20.01; Reason blank | Not saved. Error "Discount Reason is required above 20%" shown on the Discount_Reason__c field | P1 | Boundary |
| VR-003 | Discount 21 with reason saves | Same | Sales Rep | Same | Discount__c = 21; Reason = "Competitive" | Saves | P2 | Functional |
| VR-004 | Blank discount saves | Same | Sales Rep | Same | Discount__c blank | Saves (confirm the formula's blank-handling setting) | P3 | Boundary |
| VR-005 | Rule enforced via Kanban/inline edit | Same | Sales Rep | Inline edit Discount__c = 25 from a list view | Reason blank | Error shown; the value is not saved | P2 | Negative |
| VR-006 | Rule enforced on bulk load; valid rows succeed | 10 opps owned by the rep | Sales Rep via Data Loader | Update a CSV of 5 rows with Discount__c = 25 and no reason, plus 5 valid rows | CSV attached | The 5 invalid rows fail with the VR message in the error file. The 5 valid rows succeed | P2 | Negative |
| VR-007 | Integration user bypasses the rule | Integration user has PS with Bypass_VR | Integration User | Update via API Discount__c = 30, no reason | — | Saves | P1 | Security |

## 5. Record-triggered flow

Flow "Opp_ClosedWon_CreateOnboardingCase" (after-save): when StageName changes to Closed Won, create a Case for the Onboarding queue.

| ID | Title | Preconditions | Persona | Steps | Test Data | Expected Result | Priority | Type |
|---|---|---|---|---|---|---|---|---|
| FLW-001 | Closed Won creates one onboarding case | Open opp at Negotiation | Sales Rep | Change Stage to Closed Won → Save | — | Exactly 1 Case: Origin = "Internal", Owner = Onboarding queue, Account = opp account, Opportunity__c = opp | P1 | Functional |
| FLW-002 | Editing a Closed Won opp does not create a 2nd case | After FLW-001 | Sales Rep | Edit the Description field → Save | — | Still exactly 1 case | P1 | Negative |
| FLW-003 | Bulk close 200 opps | 200 open opps | Integration User via Data Loader | Update all 200 to Closed Won in one batch | CSV | 200 cases created, no limit errors, each linked to the right opp | P1 | Performance/Bulk |
| FLW-004 | Fault path when case creation fails | Temporarily add a VR on Case that blocks Origin = "Internal" (sandbox) | Sales Rep | Close Won an opp | — | Per design: either the opp save fails with a friendly message, or the opp saves and the admin receives a fault email. No unhandled "An unhandled fault has occurred" for the user | P2 | Negative |

## 6. Sales Cloud: lead conversion

| ID | Title | Preconditions | Persona | Steps | Test Data | Expected Result | Priority | Type |
|---|---|---|---|---|---|---|---|---|
| LEAD-010 | Convert lead to new account, contact, opp with mapped custom fields | Lead "QA Lead 10" (Company: Northwind QA, Industry__c = Retail, Lead_Score__c = 85) owned by the SDR; field mapping Lead.Lead_Score__c → Opportunity.Lead_Score__c | SDR (Profile: Sales User; PS: SDR) | 1. Open the lead → Convert<br>2. Account: Create New; Contact: Create New; Opp name "Northwind QA – New"<br>3. Converted Status = "Qualified"<br>4. Convert | As listed | Account "Northwind QA" (Industry = Retail), Contact, and Opp are created. Opp.Lead_Score__c = 85. The lead is converted and read-only. Lead activities move to the contact | P1 | Functional |
| LEAD-011 | Convert into an existing account does not create a duplicate | Account "Northwind QA" exists | SDR | Convert the lead, choosing the existing account | — | No new account. Contact linked to the existing account. Existing account fields unchanged | P1 | Functional |
| LEAD-012 | Converted lead is read-only for the SDR | After LEAD-010 | SDR (without "View and Edit Converted Leads") | Open the converted lead URL | — | The lead can't be edited, and the user is redirected to or shown the converted records | P3 | Security |

## 7. Service Cloud: milestone target

Business hours: Mon–Fri 09:00–17:00 (Asia/Kolkata). Resolution milestone: 8 business hours.

| ID | Title | Preconditions | Persona | Steps | Test Data | Expected Result | Priority | Type |
|---|---|---|---|---|---|---|---|---|
| SLA-001 | Resolution target spans the weekend | Account has an active "Premium" entitlement | Support Agent | Create a case on Friday 15:00 IST | — | Resolution milestone Target = Monday 15:00 IST (2h Fri + 6h Mon) | P1 | Boundary |
| SLA-002 | Case created after hours starts the clock next business morning | Same | Support Agent | Create a case on Tue 18:30 IST | — | Target = Wednesday 17:00 IST | P1 | Boundary |
| SLA-003 | Holiday is skipped | Fri 15 Aug added as a Holiday on the business hours (year where 14 Aug is a Thursday) | Support Agent | Create a case on Thu 14 Aug 13:00 IST | — | 4h on Thu 14 Aug (13:00–17:00) + skip Fri 15 Aug (holiday) and the weekend + 4h on Mon 18 Aug (09:00–13:00) → Target = Mon 18 Aug 13:00 IST. **Compute against the actual calendar year.** | P2 | Boundary |

> SLA-003 shows the habit to keep: write out the arithmetic in the expected result so a reviewer can check it, and tell
> the user to confirm the dates against the real calendar.

## 8. CPQ: slab discount schedule

Discount schedule "Seats Slab", Type = Slab, tiers: 1–9 = 0%, 10–49 = 10%, 50+ = 15%. Product list price = $100.

| ID | Title | Preconditions | Persona | Steps | Test Data | Expected Result | Priority | Type |
|---|---|---|---|---|---|---|---|---|
| CPQ-021 | Qty 9 (top of tier 1) has no discount | Quote in Draft | Sales Rep | Add product, set Qty → Calculate | Qty 9 | Net Total $900.00 | P1 | Boundary |
| CPQ-022 | Qty 10 crosses into tier 2 | Same | Sales Rep | Same | Qty 10 | 9×100 + 1×90 = $990.00 | P1 | Boundary |
| CPQ-023 | Qty 50 spans all three tiers | Same | Sales Rep | Same | Qty 50 | 900 + 40×90 + 1×85 = $4,585.00 (if 50 is in tier 3. **Confirm the upper-bound convention**: if tier 2 includes 50, expect 900 + 41×90 = $4,590.00) | P1 | Boundary |
| CPQ-024 | Same qty on a Range schedule for contrast | Schedule Type switched to Range in sandbox | Sales Rep | Same | Qty 50 | 50×85 = $4,250.00 | P2 | Functional |

## 9. Permission matrix example

Feature: new `Contract_Value__c` and `Legal_Review__c` on Opportunity. OWD Opportunity = Private.

| Persona (Profile + PS/PSG) | Object | Create | Read | Edit | Delete | View All | Modify All | Contract_Value__c | Legal_Review__c | Record access notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Sales Rep (Sales User + Sales_Core) | Opportunity | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | Read | Hidden | Own records + team membership |
| Sales Manager (Sales User + Sales_Manager) | Opportunity | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | Edit | Read | Own + subordinates via role hierarchy |
| Legal (Legal User + Legal_Review) | Opportunity | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | Read | Edit | Criteria-based sharing: Stage = Negotiation → Legal group (Read/Write) |
| Finance (Finance User + Finance_Read) | Opportunity | ❌ | ✅ | ❌ | ❌ | ✅ | ❌ | Read | Read | All opps via View All (confirm intended) |
| Integration (API Only + Integration_Sync) | Opportunity | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ | Edit | Edit | Modify All, used by the CPQ sync. Must bypass VRs via custom permission |
| Support Agent (Service User) **(denied)** | Opportunity | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | Hidden | Hidden | No access |

Derived tests: for every cell marked Hidden or Read, write at least one negative test (UI + report + API). For every
"Record access notes" entry, write one test proving the persona can access the intended records and one proving they can't access
records outside that scope.

## 10. Defect report example

```
Title: [CPQ Renewal] Renewal quote ignores account's 5% uplift; renewal lines priced at prior net for Renewals Manager
Environment: UAT sandbox "uat2", Winter '26 (confirm), Salesforce CPQ 2xx.x (record exact version)
Persona / User: qa.renewals@acme.uat (Profile: Sales User; PSG: CPQ_Renewals; Role: Renewals EMEA)
Severity: S2 Major
Priority: P1 (every renewal under-priced; revenue impact)
Frequency: Always (3/3)

Preconditions:
- Account "Initech QA": renewal pricing method = Uplift, uplift rate = 5% (confirm field names on Account/Contract in your org)
- Contract 00000456 (12 months, ending 31-Mar) with subscription "Data Connector", qty 30, net unit price $200.00
- "Data Connector" list price unchanged at $250

Steps to Reproduce:
1. Open Contract 00000456 → tick Renewal Quoted (or Renewal Forecast, then create the renewal quote)
2. Open the generated renewal quote in the Quote Line Editor
3. Click Calculate

Expected Result:
"Data Connector" qty 30 at $210.00 net unit ($200.00 × 1.05); renewal net total $6,300.00 for the 12-month term.

Actual Result:
Net unit $200.00; net total $6,000.00 (−$300.00 vs expected). Uplift field on the contract shows 5%,
but the quote line's waterfall shows no uplift applied (attach QLE screenshot and the line's List/Special/Regular/Customer/Net fields).

Evidence: QLE screenshot, SBQQ__QuoteLine__c export for the line, Contract and Account renewal fields, Quote Id a0X…
Suspected Area: Renewal pricing method/uplift not copied from Account to Contract at contracting time; or a price rule
setting Special Price on renewal lines that overrides the uplift. Check the Contract's renewal fields first.
Workaround: Manually apply the 5% via additional discount (negative) on renewal lines (not acceptable for go-live)
Regression Risk / Related Tests: REN-001..REN-012 (renewals: Same / List / Uplift), CPQ-040..CPQ-055 (amendments before renewal)
```

## 11. UAT script example

UAT steps are written in business language, so a sales ops user can run them without knowing the configuration:

| ID | Scenario | Who | Steps | What you should see | Pass/Fail | Comments |
|---|---|---|---|---|---|---|
| UAT-S-01 | Win a new deal and hand it to onboarding | Account Executive | 1. Open your opportunity "Northwind – Platform"<br>2. Move it to **Closed Won** using the path<br>3. Fill in the Win Reason when prompted | The opportunity shows Closed Won. Within a minute, an onboarding case appears in the opportunity's Related tab, assigned to the Onboarding team | | |
| UAT-S-02 | Discounts above 20% need a reason | Account Executive | 1. Edit the opportunity<br>2. Enter a 25% discount without a reason<br>3. Save | You are asked to enter a Discount Reason, and the change is not saved until you do | | |

## 12. Regression suite structure

```
Regression Suite – <Release / Sprint>
├── Smoke (≤15%, run on every deployment): login per persona, create/edit core records, key flows fire, key integrations up
├── Security: permission matrix negatives, sharing, FLS across channels, profile/PSG changes in this release
├── Sales Cloud: lead → opp → quote → closed won; forecasts
├── Service Cloud: email-to-case → routing → SLA → close; portal
├── Revenue Cloud: quote → order → contract → amend → renew → invoice
├── Automation: flows, VRs, approvals (positive, negative, bulk)
└── Integrations / data: API users, nightly jobs, imports
```

Tag each case with **Regression** plus its area. Rank by risk: security and money first, then core processes, then
convenience features. After each release, add a case for every escaped defect, so the suite grows from real failures.

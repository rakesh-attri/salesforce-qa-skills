# Sales Cloud: Processes, Objects, and Test Scenarios

Pair this file with `admin-and-security.md` whenever access, record types, validation rules, or Flows are involved.

## Contents
1. [Key objects and relationships](#1-key-objects-and-relationships)
2. [Leads: capture, assignment, qualification](#2-leads-capture-assignment-qualification)
3. [Lead conversion](#3-lead-conversion)
4. [Accounts and contacts](#4-accounts-and-contacts)
5. [Opportunities, stages, sales processes](#5-opportunities-stages-sales-processes)
6. [Products, price books, opportunity products](#6-products-price-books-opportunity-products)
7. [Standard Quotes (non-CPQ)](#7-standard-quotes-non-cpq)
8. [Forecasting](#8-forecasting)
9. [Teams, splits, territories, campaigns](#9-teams-splits-territories-campaigns)
10. [End-to-end scenarios](#10-end-to-end-scenarios)
11. [Common defects](#11-common-defects)

---

## 1. Key objects and relationships

| Object (API) | Notes for testers |
|---|---|
| Lead | Pre-qualification. Converted leads become read-only for most users. |
| Account | Business accounts. **Person Accounts** if enabled (enabling them can't be undone, so confirm in the org). |
| Contact | Child of Account (lookup). Contact sharing may be Controlled by Parent. |
| Opportunity | Child of Account. Stage drives Probability and Forecast Category defaults. |
| OpportunityLineItem | "Opportunity Product". Requires a PricebookEntry in the opportunity's price book. |
| Product2, Pricebook2, PricebookEntry | Catalog and prices. The Standard Price Book entry must exist before custom price book entries. |
| OpportunityContactRole | Contacts' roles on a deal, with one Primary. |
| Quote, QuoteLineItem | Standard Quotes (not CPQ). One synced quote per opportunity. |
| Campaign, CampaignMember | Marketing attribution and member status. |
| OpportunityTeamMember, AccountTeamMember | Per-record access and roles. |
| OpportunitySplit | Revenue / overlay credit (if Splits are enabled). |
| ForecastingItem, ForecastingQuota, etc. | Collaborative Forecasts data (if enabled). |

## 2. Leads: capture, assignment, qualification

**Capture channels**: manual entry, list import (Data Import Wizard / Data Loader), Web-to-Lead, API/integration
(marketing automation), and lead creation from other features. Web-to-Lead has a daily submission limit, so confirm
the current limit and overflow behaviour for the org's edition.

**Assignment**: only **one lead assignment rule is active** at a time. Its entries are evaluated in order, and the first match
wins. A lead that matches no entry goes to the **default lead owner** (Lead Settings). In the UI, assignment runs when the
"Assign using active assignment rule" checkbox is set. Via the API, it runs only if the caller requests it, for example with the assignment
rule header. Web-to-Lead uses the active rule.

**Test scenarios**
- Each assignment rule entry: a lead that matches entry N is assigned to the right user/queue. A lead that matches entries N and
  N+1 goes to N, because order matters.
- No match: the lead is assigned to the default lead owner.
- API insert *without* the assignment header: the lead stays with the integration user. Is that intended?
- Queue assignment: queue members see the lead in the queue list view and can accept it. Non-members can't
  (under Private OWD).
- Web-to-Lead: required fields are enforced by the form, not by Salesforce validation, and validation rule failures
  reject the submission. Check the admin notification. Test special characters and non-ASCII names. Check the
  auto-response rule sends the correct template per criteria.
- Duplicate rules: creating a lead that matches an existing lead/contact by the matching rule produces an alert or a block as
  configured. Test the import path too, since import duplicate handling may differ from the UI.
- Lead Status values and Path: each status transition is allowed, and the key fields per stage are shown.

## 3. Lead conversion

**What happens**: conversion creates or matches an **Account** and a **Contact**, and optionally an **Opportunity**
("Don't create an opportunity" option). It sets the lead's Converted Status (a picklist value flagged as converted), moves
activities and campaign memberships to the contact, and makes the lead read-only. Users can view or edit converted leads only
with the "View and Edit Converted Leads" permission. **Custom field mapping** (Setup → Lead → Map Lead Fields)
copies lead custom fields to account/contact/opportunity fields of compatible types.

**Test scenarios**
- Convert into a **new** account + contact + opportunity. All standard and mapped custom fields carry over
  with correct values. Picklist values must exist on the target field, and on the record type.
- Convert into an **existing** account and **existing** contact (duplicate matching). No duplicate is created, and
  existing values are not overwritten unless intended. Confirm behaviour in the org.
- Convert without an opportunity. Convert with an opportunity name override.
- Record types: the converted records get the converting user's default record type for each object. Test with personas
  that have different defaults.
- Validation rules and required fields on Account/Contact/Opportunity during conversion depend on the
  "Require Validation for Converted Leads" setting. Test with the setting as configured.
- Automation: flows/triggers on Account/Contact/Opportunity fire on conversion. Check that they don't fail and roll back
  the whole conversion.
- Converted lead: read-only for users without the permission. Excluded from default lead list views.
  Lead reports include it only when filtered for converted leads.
- Campaign influence and Primary Campaign Source on the new opportunity, if configured.
- Person Accounts (if enabled): conversion without a company name creates a person account. Confirm in the org.
- Bulk/API conversion (for example, marketing automation converting leads): check the results match UI conversion.

## 4. Accounts and contacts

**Test scenarios**
- Account hierarchy (Parent Account) and roll-ups. No circular hierarchy is allowed.
- Account owner change: the "transfer" options for open opportunities, cases, and team members behave as selected.
  Sharing recalculates (check the old owner's access).
- Contact to multiple accounts (if "Contacts to Multiple Accounts" is enabled): indirect relationships appear, and
  security follows the primary account. Confirm in the org.
- Account merge / contact merge: the master record's values are kept as selected, related records re-parent, and
  automation on merge runs (merges fire delete triggers on the losing records).
- Duplicate rules on Account/Contact create, edit, and import.

## 5. Opportunities, stages, sales processes

**How it works**: the Stage picklist values carry a default **Probability** and **Forecast Category**. A **Sales Process**
(one per record type) restricts which stages are available. Closed Won/Closed Lost are determined by the stage's
Type. **Amount**: when an opportunity has products, Amount is the sum of the line totals and can't be edited directly.
Close Date drives forecast period placement.

**Test scenarios**
- Each stage in each sales process: the correct probability/forecast category defaults are applied. A user override of
  probability is allowed or blocked as designed.
- Stage regression, for example from Negotiation back to Prospecting: allowed? A validation rule may block it. Test
  Kanban drag and Path "Mark Stage as Complete", as well as edit.
- Closed Won requirements, which are often validation rules (Primary contact role present, products added, required fields).
  Check each one is enforced on every channel, including Kanban and the API.
- Close Date in the past on open opportunities, and how the forecast and reports treat it.
- Amount with and without products. Adding/removing products recalculates Amount. Multi-currency: Amount in
  the opportunity currency, with conversion in reports at corporate/dated exchange rates (if Advanced Currency
  Management is enabled, check dated rates by Close Date).
- Opportunity record type change: the sales process changes and the current stage may be invalid.
- Path and Guidance for Success per record type.
- Opportunity Contact Roles: a Primary flag is set. Validation rules that require a contact role, where supported, behave as
  designed. Confirm how the org enforces it (flow vs. validation rule).

## 6. Products, price books, opportunity products

**How it works**: a Product2 needs a **standard price** (Standard Price Book entry) before it can be added to a custom
price book. An opportunity uses one price book. Changing the price book removes the existing products, and the UI warns
about this. A PricebookEntry is per product, per price book, per currency (in multi-currency orgs). Inactive products or
entries can't be added. Quantity and revenue **schedules** may be enabled per product.

**Test scenarios**
- Add products as a rep. Only active entries from the opportunity's price book (in the opportunity currency) are offered.
- Sales Price defaults to List Price. Overriding Sales Price and Discount (if the Discount field is used) gives the correct
  Total Price.
- Rounding: quantity with decimals, and currency decimal places.
- Price book access: price books are shared or restricted. The rep can choose only permitted price books.
- Deactivate a product used on open opportunities. The existing lines remain, and the product can't be added again.
- Product schedules: establish the schedule, and check that the revenue/quantity split per period and re-scheduling work when
  the date changes.
- Opportunity products in reports, filtered by product family.

## 7. Standard Quotes (non-CPQ)

If Salesforce CPQ or Revenue Cloud quoting is used instead, read `revenue-cloud.md`.

**How it works**: a Quote belongs to an Opportunity. Many quotes are allowed, but **only one is synced** at a time. While
synced, changes to quote line items and opportunity products sync both ways. Quote PDFs are generated from quote templates
and can be emailed from the quote.

**Test scenarios**
- Create a quote from an opportunity with products. The lines copy over, and totals, discount, tax, and shipping fields calculate.
- Start sync. Then edit the quote line, which updates the opportunity product, and the reverse. Stop sync, and the edits no longer sync.
- Sync a second quote. The first quote stops syncing.
- Generate a PDF. Template fields, line items, totals, and branding are correct for long line lists (pagination) and for
  multi-currency.
- Email quote: the PDF is attached and the activity is logged.
- Security: a rep can't edit a quote on an opportunity they can only read.

## 8. Forecasting

**How it works** (Collaborative Forecasts, if enabled): forecast types (for example opportunity revenue, quantity, product family,
or splits), a forecast hierarchy based on roles, forecast categories (Pipeline, Best Case, Commit, Closed, Omitted), managers'
adjustments, quotas, and forecast periods (monthly/quarterly). Opportunities roll up to the owner's forecast by
Close Date and Forecast Category. **The available forecast types and settings vary by edition and configuration, so confirm in
the org.**

**Test scenarios**
- An opportunity moved to Commit appears in the owner's Commit for the period of its Close Date.
- Moving the Close Date to the next quarter moves the amount between periods.
- The manager sees the roll-up of subordinates and can apply an adjustment. Check the adjusted and unadjusted views.
- Users who aren't in the forecast hierarchy, or not enabled for forecasts, don't appear in it.
- Quotas show attainment correctly. Multi-currency conversion uses the expected rate.
- Split forecasts (if used) credit each split owner correctly.

## 9. Teams, splits, territories, campaigns

- **Opportunity Teams / Account Teams**: adding a member grants the configured access (Read or Read/Write). Default teams
  are added on new records if configured. On owner change, team retention follows the options selected.
- **Opportunity Splits**: revenue splits must total 100%. Overlay splits don't need to. Each split owner gets credit in
  reports and forecasts. Changing the opportunity owner updates splits as configured.
- **Enterprise Territory Management** (if enabled): account assignment rules put accounts in territories, territory
  members get access per the territory access levels, and the opportunity territory assignment follows the filter logic.
  Test model activation in a sandbox, plus account re-assignment after rule changes.
- **Campaigns**: member statuses per campaign (Sent/Responded), Campaign Hierarchy roll-ups, Primary Campaign
  Source, and Campaign Influence (if enabled, and the model depends on configuration).

## 10. End-to-end scenarios

Use these as the backbone of a Sales Cloud regression or UAT pack. Each should run as the real personas.

1. **Inbound lead to Closed Won**: Web-to-Lead → assignment to the regional queue → SDR accepts → qualifies (status
   changes, Path key fields) → converts to new Account/Contact/Opportunity → AE adds products from the regional
   price book → creates and syncs a quote → sends the PDF → moves through stages (validations at each stage) → Closed Won →
   downstream automation fires (for example an Order or Contract via flow, a notification, or an integration message).
2. **Existing customer upsell**: an AE creates an opportunity on an existing account with an existing contact → adds products
   with a discount over threshold → approval required (if configured) → approved → Closed Won → forecast updates.
3. **Lost deal**: the opportunity moves to Closed Lost and a Loss Reason is required. The forecast category changes to Omitted. Reports
   reflect the change.
4. **Ownership change mid-cycle**: the account is transferred to a new AE with open opportunities → access, teams, splits,
   and forecasts move as intended, and the old AE's access changes accordingly.
5. **Bulk load**: import 1,000 leads with mixed valid and invalid rows via Data Loader → assignment and duplicate rules behave,
   invalid rows fail with clear errors, and no flow limit errors occur.

## 11. Common defects

- An API/integration-created lead is not assigned because the assignment rule header was not set.
- A lead custom field is not mapped on conversion, so the data is lost. A picklist mapping fails because the target value is missing.
- Conversion fails because of a validation rule or flow on the target object. The user sees a generic error.
- Kanban drag or Path "Mark Stage as Complete" bypasses a check that was implemented only on the page layout or in a
  screen flow.
- A stage probability is edited manually, so forecasts are wrong. Or the forecast category does not match the stage after a stage
  value change.
- The price book is changed on an opportunity with products, so the products are deleted unexpectedly.
- The quote sync is overwritten by an integration updating opportunity products.
- A currency mismatch: a product is added with no price book entry in the opportunity currency, so it is "not found".
- Splits don't total 100% after an owner change. Forecasts are double-counted.
- Duplicate rules block the integration user's legitimate updates.
- A territory realignment removes access that reps relied on, with no communication or test.

# Revenue Cloud: CPQ and Revenue Lifecycle Management

## First: establish which product the org uses

"Revenue Cloud" has meant different things over time, and the answer changes every test:

| What the user may call it | What it is | Tell-tale signs |
|---|---|---|
| **Salesforce CPQ** (often with **Salesforce Billing**) | A **managed package**. Namespace `SBQQ__` (CPQ), `blng__` (Billing), `sbaa__` (Advanced Approvals) | Objects like `SBQQ__Quote__c`, the Quote Line Editor (QLE), a package version in Installed Packages |
| **Revenue Cloud** on the core platform (formerly marketed as **Revenue Lifecycle Management / RLM**, and also as "Revenue Cloud Advanced") | Native platform features: Product Catalog Management, Salesforce Pricing, Product Configurator, Transaction Management on standard Quote/Order, Dynamic Revenue Orchestrator, Asset lifecycle, Billing | Standard `Quote`/`Order` with **Product Selling Models**, **pricing procedures**, context definitions, no `SBQQ__` namespace |
| **Standard Quotes** | Basic Sales Cloud quoting, which is neither of the above | Standard `Quote` without CPQ or Revenue Cloud features. See `sales-cloud.md` §7 |

If the request doesn't make this clear, **ask**, or state the assumption explicitly. Product names, feature names, and
availability in this area change between releases and licences, so add a "Confirm in your org" line for any
release-specific behaviour. Record the CPQ package version in every defect.

## Contents
1. [CPQ: key objects](#1-cpq-key-objects)
2. [CPQ: product configuration (bundles, product rules)](#2-cpq-product-configuration)
3. [CPQ: pricing (waterfall, price rules, discount schedules)](#3-cpq-pricing)
4. [CPQ: quote documents and approvals](#4-cpq-quote-documents-and-approvals)
5. [CPQ: subscriptions, contracts, amendments, renewals](#5-cpq-subscriptions-contracts-amendments-renewals)
6. [CPQ: orders and billing](#6-cpq-orders-and-billing)
7. [Revenue Cloud (native) / RLM](#7-revenue-cloud-native--rlm)
8. [End-to-end scenarios](#8-end-to-end-scenarios)
9. [Common defects](#9-common-defects)

---

## 1. CPQ: key objects

| Object | Purpose |
|---|---|
| `SBQQ__Quote__c` | The CPQ quote. **Primary** quote lines sync to the opportunity products. |
| `SBQQ__QuoteLine__c`, `SBQQ__QuoteLineGroup__c` | Lines (with the full price waterfall fields) and optional groups. |
| `Product2` + CPQ fields | Pricing Method (List, Cost, Block, Percent of Total), Subscription Pricing/Type/Term, Configuration Type, etc. |
| `SBQQ__ProductFeature__c`, `SBQQ__ProductOption__c`, `SBQQ__OptionConstraint__c`, `SBQQ__ConfigurationAttribute__c` | Bundle structure. |
| `SBQQ__ProductRule__c` + `SBQQ__ErrorCondition__c` + `SBQQ__ProductAction__c` | Validation, Alert, Selection, and Filter rules. |
| `SBQQ__PriceRule__c` + `SBQQ__PriceCondition__c` + `SBQQ__PriceAction__c` | Pricing automation. |
| `SBQQ__LookupQuery__c` / lookup data, `SBQQ__SummaryVariable__c` | Inputs to rules. |
| `SBQQ__DiscountSchedule__c` + `SBQQ__DiscountTier__c` | Volume and term discounts. |
| `SBQQ__BlockPrice__c`, `SBQQ__ContractedPrice__c` | Block pricing, and account-specific prices. |
| `SBQQ__QuoteTemplate__c`, `SBQQ__TemplateContent__c`, `SBQQ__QuoteDocument__c` | Output documents. |
| `Contract`, `SBQQ__Subscription__c`, `Asset` | Post-sale records for amendments and renewals. |
| `Order`, `OrderItem` (with CPQ fields) | Orders created from quotes. |

**Twin fields**: custom fields with the same API name and type on quote line, opportunity product, order product, and
subscription are copied along the flow. Test that new custom fields propagate end to end.

## 2. CPQ: product configuration

**How it works**: a bundle (Configuration Type Required/Allowed) has Features grouping Options. Options can be
Component, Accessory, or Related Product. A *Bundled* option's price is included in the parent. Min/max, required, selected, and
quantity-editable flags are set per option. Option constraints enforce dependencies and exclusions. Configuration
attributes push values to options. **Product rules**:
- *Validation*: blocks save with an error message.
- *Alert*: warns, but the user can continue.
- *Selection*: adds, removes, shows, hides, enables, or disables options.
- *Filter*: filters the option list in dynamic search.

Product rules have an evaluation event (Load, Edit, Save, Always) and a scope (Product or Quote).

**Test scenarios**
- Bundle opens with the default selected options. Required options can't be removed. Min/max option counts are enforced.
- Option constraint: selecting A requires B (B auto-selected or an error), or A excludes B (B disabled).
- Each product rule: the condition is met, so the action happens. The condition is not met, so nothing happens. Check the evaluation event timing (rule
  fires on Load vs. Save). Validation blocks save with the exact message. Alert allows continue.
- Nested bundles (bundle within a bundle): pricing and rules apply at each level.
- Reconfigure an existing bundle on the quote: the previous selections are retained, and rules re-run.
- Quantity behaviour: option quantity scales with the parent quantity, if configured.
- Configuration attributes set values on all relevant options.
- Persona: a rep without access to certain products (price book entries or a filter rule) can't select them.

## 3. CPQ: pricing

**Price waterfall** on each quote line (field names are on `SBQQ__QuoteLine__c`):

```
List Unit Price
  → Special Price      (contracted price, block price, price rules, cost-plus, etc.)
  → Regular Unit Price (after volume/term discount schedules)
  → Customer Unit Price (after the rep's additional discount, % or amount)
  → Partner Unit Price  (after partner discount)
  → Net Unit Price      (after distributor discount)
Net Total = Net Unit Price × Quantity
```

**Proration in the waterfall (subscriptions).** For a subscription line whose term differs from the product's
default term, such as a 6-month co-terminated amendment line on a 12-month product, CPQ applies the **prorate
multiplier early in the waterfall**. *Original Price* stays at the product's per-term price, while the list, regular,
customer, and net **unit** prices on the line are prorated. For example, $100/year with a 10% discount on a half-year line
gives roughly $50 list and $45 net unit, and Net Total = Net Unit × Quantity. So:
- Write expected unit prices as **prorated** values. Expecting "$90 net unit" on a half-term line would fail a correct fix.
- If a user reports an annual-looking unit price on a part-term line, such as "$108 net" on a 6-month amendment, flag
  that proration may *also* not be applied, which could be a second defect, and ask for the Prorate Multiplier and
  Original Price values.
- Exactly which fields show prorated values can depend on the CPQ version and settings. **Confirm in the org** by
  recording Original Price, Prorate Multiplier, and each waterfall field for one known line.

**Pricing methods**: List, Cost (cost + markup), Block (price per quantity band, not per unit), and Percent of Total
(a percentage of the other lines' totals, for example support at 20%).

**Discount schedules**: **Range** applies one tier's discount to *all* units, based on the total quantity. **Slab** applies each tier's
discount only to the units *within* that tier. The discount unit is Percent or Amount. Options can aggregate quantity across
products or quotes. Test tier boundaries carefully. **Confirm in your org** whether a tier's upper bound is inclusive or
exclusive for the CPQ version, and design the test data to prove it.

**Price rules**: conditions (All/Any/Custom logic) and actions that set fields (often Special Price or Discount).
**Evaluation events**: On Initialization, Before Calculate, On Calculate, After Calculate. **Evaluation order** sets
the sequence when several rules apply. Rules can target the calculator (QLE) or the configurator. Lookup queries and summary
variables feed conditions and actions.

**Quote Calculator Plugin (QCP)**: custom JavaScript that runs in the calculation. If present, it's a common source of
behaviour not visible in config, so ask about it.

**Test scenarios**
- **Waterfall check**: one line through every step with known numbers. Verify each intermediate field, not just Net Total.
- **Range vs. slab** with the tiers 1–9: 0%, 10–49: 10%, 50+: 15%:
  - Range, qty 50 at $100 list: all 50 units at 15% off, so Regular $85, total $4,250.
  - Slab, qty 50 at $100: 9 × $100 + 40 × $90 + 1 × $85 = $900 + $3,600 + $85 = $4,585 (if 50 falls in the 50+ tier).
  - Test qty 9, 10, 49, 50, 51 to prove the boundaries.
- **Contracted price** for the account overrides the list price. Expired contracted prices are not used.
- **Block pricing**: qty 1–10 → $1,000 flat, qty 11–20 → $1,800 flat. The Net Total equals the block, not unit × qty.
- **Percent of Total**: the support line updates when the hardware lines change. Lines excluded from the base are excluded.
- **Price rules**: each condition branch, the evaluation event timing (does the value appear on initialization or after
  Calculate?), evaluation order conflicts (two rules writing the same field), and lookup table miss (no matching row).
- **Discount limits**: a rep's additional discount over the threshold triggers approval or is blocked (via a validation product rule
  or approvals).
- **Partner/distributor discounts**: applied in the correct order.
- **Rounding and currency**: multi-currency quotes use the right price book entry. Check the rounding at each step vs. on the total.
- **Primary quote sync**: marking the quote Primary creates/updates the opportunity products, and the Opportunity Amount matches the quote Net Amount.
  Switching the primary quote replaces the products.
- **Performance**: large quotes (hundreds of lines). Check the calculation time and whether the org uses large-quote or background
  calculation settings. Confirm in the org.

## 4. CPQ: quote documents and approvals

- **Quote templates**: sections, line item columns, conditional sections, group subtotals, terms. Test with long quotes
  (page breaks), bundles (hide or show components), multi-currency, and languages if used. A generated document is saved
  as a Quote Document and may be emailed or sent to e-signature.
- **Approvals**: either standard approval processes on `SBQQ__Quote__c`, or **Advanced Approvals** (`sbaa__` package:
  approval rules, chains, approval variables, smart approvals). Test each rule threshold at the boundary, chain order,
  recall, re-submission after a quote edit (smart approvals may skip already-approved steps), and the quote lock while pending.

## 5. CPQ: subscriptions, contracts, amendments, renewals

**How it works**
- Subscription products have a subscription term and pricing (Fixed Price or Percent of Total). Quote start and end dates
  and the term drive **proration**. The proration precision and settings are package settings, so confirm the values in the org.
- **Contracting**: setting *Contracted* on the Opportunity (or the Order, depending on settings) creates a **Contract** with
  **Subscription** records for subscription lines and **Assets** for non-subscription lines.
- **Amendment**: "Amend" on the contract creates an amendment opportunity and quote containing the existing
  subscriptions. A quantity increase adds a prorated delta. A decrease (or a cancellation as qty 0) creates negative deltas. New
  products are **co-terminated** to the contract end date. Prices of existing lines generally keep the original contracted price.
  Repricing behaviour is controlled by settings, so confirm in the org.
- **Renewal**: *Renewal Forecast* / *Renewal Quoted* on the Contract generate a renewal opportunity and quote. The renewal
  price follows the account's renewal pricing method (for example Same, List, or Uplift with an uplift rate). Confirm the configured
  method.

**Analysing an amendment pricing defect: separate the lines first.** In an amendment quote, *existing* lines
(carried over from subscriptions) and *new/delta* lines are priced differently by design. Existing lines generally
keep the contracted price. New lines are usually priced from the current price book, subject to settings, contracted
prices, and discount schedules. Before calling a price "wrong":
1. Say which lines are definitely wrong, and which depend on a pricing-policy decision. Did the rep raise the quantity on the
   existing line, or add a new line? These behave differently.
2. Check the dates. Is the amendment start date before or after the price book change? Backdated amendments are a
   common source of confusion.
3. Show the expected numbers both ways (month-based vs day-based proration, old vs new price) and ask the user to
   confirm the policy.
4. Include a regression test proving the fix doesn't over-correct, for example new-business quotes and genuinely new
   lines still get the new price.

**Test scenarios**
- Proration: a 12-month subscription at $1,200 with a mid-term start (for example 7 months remaining) gives the expected prorated amount
  using the org's precision setting (day-based vs. month-based results differ, so compute both and confirm which is configured).
- Contracting: the contract's start/end dates, subscriptions with the correct quantities/prices/dates, and assets for one-time products.
- **Amendment** (high defect area):
  - Increase quantity mid-term: the delta line is prorated from the amendment start date to the contract end date.
  - Decrease and cancel: negative lines, and correct credit amounts.
  - Add a new product: co-terminated end date, prorated price.
  - Existing lines keep the contracted price even if the list price changed. Check that discount schedules and price rules on
    the amendment don't unintentionally reprice existing lines.
  - Amend twice, then renew: the renewal quantities equal the net of all amendments.
  - Amend a **bundle**: existing components keep their prices, a new option inside the bundle is priced and co-terminated
    correctly, and bundled (included) options stay at $0.
  - **Percent of Total** products, such as support at 20%, recalculate on the amendment delta only, not on the whole contract again.
  - **Multi-currency**: the amendment quote inherits the contract or quote currency, and prices come from the matching currency
    price book entry.
  - **Backdated vs future-dated** amendment start dates relative to a price book change.
- **Renewal**: the renewal quote's lines, quantities, term, and pricing method (uplift %). Renewal of cancelled subscriptions is excluded.
  Check co-terminated renewals when multiple contracts are combined (if used).
- MDQ (multi-dimensional quoting, if used): segments per year/quarter/month have their own prices and discounts. Amending a
  segmented product affects only the correct segments.

## 6. CPQ: orders and billing

- **Orders**: created from the quote ("Ordered" on the quote/opportunity, or the Create Order action, per settings). Order products mirror
  the quote lines (including twin fields), and order start dates are set. Activation is required before contracting from the order (if
  contracting is by order). Split orders by date or by group, if configured.
- **Salesforce Billing** (if installed): products carry billing, tax, and revenue recognition rules. Orders generate
  billing schedules and invoices. Test invoice amounts per billing frequency (monthly in advance vs. in arrears), proration
  on partial periods, amendment credits, tax calculation, and payment application. Confirm the configured rules.

## 7. Revenue Cloud (native) / RLM

Confirm the exact feature set and names in the org. The capabilities commonly involved:

| Capability | What to test |
|---|---|
| **Product Catalog Management** (catalogs, categories, product classifications and attributes) | Products appear in the right catalog/category. Attribute values and their defaults/allowed values are enforced. |
| **Product Selling Models** (for example One Time, Term Defined, Evergreen) and their options | Each product offers the correct selling models. Term and pricing behave per model. |
| **Salesforce Pricing** (pricing procedures, price books, decision-table-driven pricing elements, context definitions) | Run the pricing procedure for each pricing path. Verify each step's output, the price waterfall/log (if exposed), and the fallback when no matching row exists. |
| **Product Configurator** (rules, attributes, bundles) | Similar to CPQ bundles and product rules: required/excluded components and attribute-driven rules. |
| **Transaction Management** (standard Quote/Order with Revenue Cloud features) | Quote → order conversion. Line items carry the selling model, term, and pricing details. |
| **Asset lifecycle** (amend, renew, cancel assets, and asset state periods) | The same proration/co-termination logic as CPQ amendments, but on assets. Verify the asset state periods after each action. |
| **Dynamic Revenue Orchestrator (DRO)** | Order decomposition into fulfillment plans and steps. Steps run in sequence with dependencies, and failures and retries surface correctly. |
| **Billing** (native) | Billing schedules and invoices from orders and assets. Proration and credits on amendments. |

Because these features change across releases, **ask the user for the release and enabled features**, and
phrase release-specific expectations as "Confirm in your org: …".

## 8. End-to-end scenarios

1. **New logo, bundle + subscription**: create an opportunity → CPQ quote → configure the bundle (rules fire) → apply a 25% discount (approval
   required) → approve → generate and send the document → mark Primary (opportunity products sync) → Closed Won → order → activate →
   contract (subscriptions and assets) → invoice (if Billing is installed).
2. **Mid-term upsell (amendment)**: amend the contract in month 5 → add 10 seats and a new add-on → proration and co-termination
   are correct → order the delta → the invoice shows only the prorated delta.
3. **Downsell / partial cancel**: amend → reduce the quantity → negative lines and credits → contract updated.
4. **Renewal with uplift**: renewal forecast → renewal quote at the uplift % → renew some lines and cancel others → new contract.
5. **Contracted pricing**: a customer with a contracted price → new quote uses the contracted price → the contracted price expires → the next
   quote uses list price.

## 9. Common defects

- Discount schedule tier boundary is off by one (a range vs. slab misunderstanding, or the upper bound treated as inclusive).
- A price rule fires on the wrong evaluation event, so the value shows only after a second Calculate, or never on initialization.
- Two price rules write the same field, and evaluation order produces a different result than intended.
- An amendment reprices existing subscriptions (a list price change leaks into the amendment) or doesn't prorate the delta.
- New lines are not co-terminated on amendment, or renewal quantities ignore an earlier amendment.
- A twin field is not created on one of the objects, so the custom data is lost between quote → order → subscription.
- The primary quote doesn't sync to the opportunity products, or the Opportunity Amount ≠ the quote Net Amount (rounding, or a line excluded).
- The QCP (JavaScript) has logic nobody documented. It behaves differently from price rules for certain line types.
- A quote template shows bundle components that should be hidden, totals don't match the QLE, or the page breaks split a line.
- An Advanced Approvals rule threshold uses > instead of ≥, so exactly-at-threshold discounts skip approval.
- Proration precision differs between environments (a package setting not migrated), so sandbox and production totals differ.
- A CPQ package upgrade in the sandbox changes calculation behaviour. Always record the package version in defects.

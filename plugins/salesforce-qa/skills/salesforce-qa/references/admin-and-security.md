# Admin and Security: How It Works and How to Test It

Read this file for any request about who can see or do what, and about declarative config such as record types,
layouts, validation rules, Flows, and approvals.

## Contents
1. [The access model in one picture](#1-the-access-model-in-one-picture)
2. [Test setup: personas and how to test as them](#2-test-setup-personas-and-how-to-test-as-them)
3. [Profiles](#3-profiles)
4. [Permission sets and permission set groups](#4-permission-sets-and-permission-set-groups)
5. [Object permissions (CRUD, View All, Modify All)](#5-object-permissions)
6. [Field-level security (FLS)](#6-field-level-security-fls)
7. [Record access: OWD, role hierarchy, sharing](#7-record-access-owd-role-hierarchy-sharing)
8. [Record types, page layouts, Lightning pages](#8-record-types-page-layouts-lightning-pages)
9. [Validation rules](#9-validation-rules)
10. [Flows and order of execution](#10-flows-and-order-of-execution)
11. [Approval processes](#11-approval-processes)
12. [Diagnosing "why can't user X…"](#12-diagnosing-why-cant-user-x)
13. [Common defects checklist](#13-common-defects-checklist)

---

## 1. The access model in one picture

A user can act on a field of a record only when **all** of these layers allow it:

```
Licence / feature licence / permission set licence
  └─ Object permission (Create / Read / Edit / Delete / View All / Modify All)
       └─ Field-level security (Read / Edit) per field
            └─ Record access (OWD baseline → role hierarchy → sharing rules → teams / manual / implicit / Apex sharing)
                 └─ UI exposure (app, tab, record type, page layout / Lightning page, Dynamic Forms visibility)
                      └─ Business logic (validation rules, Flows, triggers, approvals / record locks)
```

Keep two points in mind:
- Profiles and permission sets grant *capabilities* (object and field level). Sharing grants *which records*.
  A permission matrix needs both.
- Page layouts and Dynamic Forms visibility are **not security**. They hide fields in one UI only, and the
  data is still reachable through reports, list views, search, and the API when FLS allows it. A field
  hidden only by layout is a classic finding when the requirement says "users must not see X".

## 2. Test setup: personas and how to test as them

- Build one **test user per persona** with the exact production combination: profile, permission sets, permission set
  groups, role, public group and queue membership, territory, and licence. Name users after the persona, for example
  `qa.salesrep@<org>.uat`.
- Run tests by logging in as that user, or with **Login As** from Setup → Users, if the org setting that allows
  admins to log in as any user is enabled. Confirm in your org. Login As is fine for UI checks. For API checks,
  authenticate as the test user, for example `sf org login web` with that user and then `sf data query`, or
  Postman with that user's OAuth token, so that the API respects the user's own FLS and sharing.
- **Never sign off a security test that was executed as System Administrator.** Admins usually hold
  "Modify All Data", "View All Data", and often bypass custom permissions.
- Useful built-in inspection tools:
  - **Sharing / Sharing Hierarchy** button on a record (Lightning) shows who has access and why. Availability
    depends on the object and the OWD setting.
  - **Permission set / user access summary** pages ("View Summary") show the effective permissions from all
    sources. Confirm availability in your org's release.
  - **Field Accessibility** (Setup → Field Accessibility) shows FLS per profile and record type.
  - **Setup Audit Trail** shows who changed config, which is useful when an environment drifts.
- Data: create records **owned by different users** in different roles. Without that, sharing tests prove
  nothing, because everyone owns their own data.

## 3. Profiles

**What it controls:** a user has exactly one profile. It typically holds the baseline object and field permissions, system
permissions, app and tab visibility, record type availability and default, page layout assignment (profile ×
record type), login hours, login IP ranges, and session settings.

> Salesforce has announced plans over several releases to move permissions off profiles and onto permission sets.
> Timelines have changed before. **Confirm in your org and the current release notes** which permissions are
> still managed on profiles.

**Test scenarios**
- Default record type per profile: create a record as each persona. The correct default is pre-selected, and
  only the assigned record types are offered.
- Page layout assignment: open the same record type as each persona. The expected layout is shown, with the
  correct sections, related lists, and buttons/actions.
- Tab and app visibility: the persona sees exactly the expected apps and tabs. A hidden tab does **not** block
  access via direct URL or related lists when object permission exists. Test that too.
- Login hours / IP ranges, if used: login outside the window or IP range is blocked, and an active session
  outside the hours is ended.
- System permissions that commonly leak: "Modify All Data", "View All Data", "Export Reports",
  "Manage Users", "API Enabled", "View Setup and Configuration", "Run Reports". Verify that each persona has
  only what is intended.

## 4. Permission sets and permission set groups

**What they control:** permission sets are **additive**. They can grant, but never remove. Permission set groups (PSGs)
bundle permission sets, and a **muting permission set** inside a PSG can remove permissions *granted by
that group* only. It cannot remove permissions from the profile or from other permission sets assigned outside the group.
Permission set licences gate some features. Some orgs use session-based permission sets, which activate only
when a session activation is triggered, for example by a flow.

**Test scenarios**
- Grant: assign the PS or PSG, and the new capability appears in the UI and works through the API.
- Revoke: remove the assignment, and the capability is gone after the user's next page load. Check the API
  too.
- Muting: a PSG with muting removes the muted permission. **Negative:** the same permission granted by the
  profile or by a separately assigned PS is still present, which is expected behaviour and not a defect.
- PSG recalculation: after a component permission set changes, the PSG status may show "Updating" before
  it becomes effective. Do not test during recalculation.
- Expiring assignments, if configured: access ends at the expiry date and time. Confirm the feature is enabled in your
  org.
- A PS that requires a permission set licence: assignment fails for users without the licence. Test that the
  provisioning process assigns the licence first.

## 5. Object permissions

- **Read / Create / Edit / Delete** are capabilities, and they are still limited by record access.
- **View All / Modify All** on an object bypass sharing for that object. These are powerful, so flag any persona
  that has them and isn't an admin or integration user.
- **View All Fields** is an object-level permission in newer releases that grants read on all fields of the
  object. Confirm availability in your org.
- Dependencies: Edit requires Read, Delete requires Edit, and Modify All requires View All. Some objects need
  Read on a parent, for example Opportunity requires Account Read.

**Test scenarios**
- Create without the permission: the New button is missing, quick actions don't offer the object, and an API insert
  fails with an insufficient access error.
- Delete without the permission: no Delete action, and an API delete fails. With the permission but without
  record ownership/edit access (OWD Private, not owner), delete still fails. This proves sharing applies.
- View All on the object: a persona sees records owned by users outside their hierarchy. Confirm the result is
  intended.

## 6. Field-level security (FLS)

**What it controls:** per field, per profile/PS: **Read** (visible) and **Edit**. Hidden means no read access at all. FLS is
enforced in the UI, in reports, list views, search results, related lists, and in API access for the user's
own session. Required-on-layout fields only apply in the UI. Universally required fields (set on the field
definition) are enforced everywhere.

**Things that can bypass FLS (test them deliberately)**
- Apex running in system mode without user-mode enforcement, such as custom LWC/Aura controllers,
  Visualforce controllers, and REST endpoints. Ask whether the code uses user-mode queries or
  `stripInaccessible`. Confirm with developers.
- Flows that run in system context. A screen flow can display or update a field that the running user can't
  see. Check the flow's "How to Run the Flow" setting.
- Formula fields that reference a hidden field. The formula's FLS is separate, so it can expose the hidden value.
- Roll-up summaries, email templates and merge fields, quote/document templates, and outbound integrations
  or exports run by an integration user.
- **Dashboards with a fixed running user**: a dashboard that runs as a specific user, such as a manager or admin,
  shows that user's data and fields to everyone who can view the dashboard. Dynamic dashboards (run as the
  logged-in user) avoid this. Report subscriptions and scheduled exports can leak in the same way.
- **Clone**: cloning a record copies field values, including approval-style flags such as `Discount_Approved__c`,
  unless automation clears them. A user who can't *edit* a field can sometimes still *get* a value into it by cloning.

**Field creation and deployment defaults**: a field created in Setup asks which profiles get FLS, and admins
often accept a broad default. A field deployed via metadata without matching field permissions is visible to no
one except users with override permissions. Check the actual FLS after deployment and before testing. Don't assume it matches
the design.

**Negative test pattern for a hidden field.** This is the canonical example the user asked for. User *without* FLS on `Margin__c`:
1. Record page: the field is not shown, and an admin-created layout containing it still does not show it.
2. List view: the column can't be added. An existing list view with the column omits it.
3. Reports: the field is not available as a column or filter. A report built by someone else that
   includes it runs without that column.
4. Global search: searching a unique value of `Margin__c` does not return the record *because of* that value,
   and the search results don't show the field.
5. API: `SELECT Margin__c FROM Opportunity` as the user returns an error indicating no access to the field,
   or omits it, depending on the API and query mode. Record the exact behaviour you see. An update that sets
   the field fails.
6. Related lists, Kanban, mobile app, and Experience Cloud pages (if applicable): the field is not shown.
7. Formula, flow, and template paths that might re-expose it (see above).

Read-only FLS: the field is visible, the inline-edit pencil is not available, and an API update fails.
An import via Data Import Wizard or Data Loader as the user does not change the value.

## 7. Record access: OWD, role hierarchy, sharing

**Organization-wide defaults (OWD)** set the baseline per object: Private, Public Read Only, Public Read/Write,
and Controlled by Parent (for detail objects in master-detail, and some standard objects). Many standard objects also
have Public Read/Write/Transfer (Lead, Case) and similar variants. **External OWD** applies to external users
(Experience Cloud) and can only be the same as or more restrictive than internal OWD.

**Role hierarchy**: users inherit access to records owned by, or shared with, users below them, when "Grant
Access Using Hierarchies" is enabled. It is always on for standard objects and can be disabled for custom objects.
Role settings also control a role's access to Opportunities and Cases on accounts it owns, and to Contacts where OWD allows that.

**Sharing mechanisms** (all only *open up* access from the OWD baseline):
- **Owner-based sharing rules**: records owned by group/role A are shared with B.
- **Criteria-based sharing rules**: records matching field criteria are shared with B. Criteria can't reference
  every field type, so confirm per field.
- **Teams**: Account, Opportunity, and Case teams give per-record access to team members.
- **Manual sharing**: the Share button. It is removed on owner change in many cases, so test that.
- **Implicit sharing**: for example, access to a child Opportunity/Case/Contact gives read access to its parent Account,
  and an Account owner gets access to its children according to the role settings.
- **Territory management**: if enabled, accounts are shared with territory members by the territory access levels.
- **Apex managed sharing**: shares written by code, such as `__Share` records with a custom row cause.
- **Restriction rules / scoping rules**: restriction rules *reduce* visible records for supported objects.
  Scoping rules change default scope in list views/search without being security. Supported objects vary
  by release, so confirm in your org.

**Private opportunities (the `Private` checkbox, `IsPrivate`)**: an opportunity marked Private is visible only to
its owner, users above the owner in the role hierarchy, and users with org-wide or object-wide override
permissions (View All / Modify All on Opportunity, View All Data / Modify All Data). Sharing rules, opportunity
teams, and manual shares do **not** grant access to it. So when a requirement says "persona X reads *all*
opportunities", a sharing rule is not equivalent to View All. Either recommend View All, or state the
IsPrivate gap and add a test for it. Confirm whether the org uses the Private checkbox at all.

**Test scenarios**
- OWD Private: Rep A cannot open Rep B's record (by URL), find it in a list view or search, or see it in reports.
  The API query returns 0 rows for it.
- Hierarchy: the Manager of Rep A sees Rep A's records. A peer manager in a sibling role does not.
- Sharing rule: a record that starts matching the criteria becomes visible to the target group. When it stops matching, access
  is removed. Allow for recalculation time on large data volumes.
- Owner change: on transfer, the old owner loses access unless another rule grants it. Manual shares and team
  membership behave as configured. Test both, because Opportunity/Account team retention on transfer has options.
- Controlled by Parent: access to the detail follows access to the master. A user without access to the master can't see the
  detail even with object Read.
- Queue ownership: queue members can access queue-owned records. Users outside the queue can't, under Private OWD.
- External users: an Experience Cloud user sees only their account's records per the external OWD and sharing sets.

## 8. Record types, page layouts, Lightning pages

- **Record types** control: picklist value subsets, the business process (Lead Process, Sales Process,
  Support Process for Status/Stage values), page layout assignment, and Lightning page activation.
- **Page layouts** control field placement, the UI-only read-only/required settings, related lists, and buttons/actions.
  **In the UI, the more restrictive of FLS and the layout wins.** A field that is Read-Only on the layout can't be
  edited on that page even when FLS grants Edit. A layout can't make an FLS-read-only field editable. This matters
  when two personas share a profile, and therefore a layout, but need different edit rights. The field must then be
  editable on the layout, with FLS doing the restricting. Test the persona who *should* edit on the real
  layout, not only the personas who shouldn't.
- **Lightning record pages** can be assigned by app, record type, profile, and form factor. **Dynamic Forms**
  and component visibility rules show or hide fields and components on a page. That is not security.

**Test scenarios**
- Picklist values per record type: each record type offers exactly the configured values. A value not in the
  record type still saves via API. That is expected behaviour, so flag it if the requirement assumes otherwise.
- Changing the record type on an existing record: the picklist values that are now invalid are kept until the next edit, and
  validation may then fire. Check that this is intended.
- Stage/status values per business process: the Opportunity Stage list matches the Sales Process for that record type.
- Layout-required vs. universally required: a layout-required field blocks UI save but not an API insert. Test
  both, and state which is intended.
- Dynamic Forms visibility rule, for example "show Discount_Reason__c when Discount__c > 10": the field appears and
  disappears correctly, **and** the field is still enforced as intended by FLS/validation (the visibility rule does
  not make it required or secure).
- Form factor: the mobile layout or page shows the critical fields.

## 9. Validation rules

**How it works:** the formula evaluates to TRUE, which means error and the record is not saved. Validation rules run on UI, API, imports, and
most automation-triggered saves, and they run *after* before-save flows and before triggers. Common bypass
pattern: `NOT($Permission.Bypass_Validation)` using a custom permission assigned to integration/admin users.

Some operations treat validation specially. For example, whether validation rules and required fields are
enforced during lead conversion depends on the Lead Settings option **"Require Validation for Converted Leads"**.
**Confirm the setting and which records it affects in your org**, and test conversion with it in its actual state.

**Test design for each rule**
1. **Positive trigger**: data that should fail produces the error message at the right location (field vs. top
   of page), with the exact text.
2. **Negative**: data that should pass saves.
3. **Boundaries**: exactly at the threshold, and one unit on each side. Include blank vs. 0 (`ISBLANK`
   vs. `ISNULL` behaviour on number fields depends on "Treat blank fields as zeroes/blanks" in the formula),
   date = TODAY(), and time zone edges for date/time fields.
4. **Picklists and record types**: `ISPICKVAL` per value, and rules scoped by record type.
5. **ISCHANGED / ISNEW / PRIORVALUE**: the rule fires on edit only, not on create, or the reverse.
6. **Bypass**: a user with the bypass custom permission can save. Users without it can't.
7. **Channels**: UI edit, inline edit, Kanban drag (Opportunity stage), quick action, mobile, API, and Data
   Loader bulk with a mix of valid and invalid rows (the invalid rows fail and the valid rows succeed).
8. **Automation collision**: a flow, trigger, or integration updating the record trips the rule. This is a common
   source of "random" errors for end users, such as "FIELD_CUSTOM_VALIDATION_EXCEPTION" in a flow fault email.

## 10. Flows and order of execution

**Flow types to know:** record-triggered (before-save for fast field updates, after-save for related records and
actions, plus asynchronous and scheduled paths), screen flows, schedule-triggered, platform-event-triggered,
and autolaunched (subflows, invoked from Apex/REST/buttons). Workflow Rules and Process Builder are legacy, and Salesforce
has ended support for them. Existing ones may still run, so include them in impact analysis if present.

**Order of execution (simplified).** Always tell the user to confirm against "Triggers and Order of Execution"
for their API version:
1. System validation (UI layout rules, field formats)
2. Before-save record-triggered flows
3. Before triggers
4. Most system validation and custom validation rules
5. Duplicate rules
6. Save to the database (not yet committed)
7. After triggers
8. Assignment rules, auto-response rules, legacy workflow rules (field updates can re-fire triggers), and escalation rules
9. After-save record-triggered flows
10. Entitlement rules, roll-up summary calculations on parents (which re-runs parent save logic), and criteria-based sharing evaluation
11. Commit. Then post-commit logic: emails, async paths, and outbound messages

**Test scenarios for a record-triggered flow**
- Entry conditions: TRUE, FALSE, and the transition case. Check the "Only when a record is updated to meet the condition
  requirements" option vs. "every time", and test the update that keeps the condition true (should it re-fire?).
- Each decision outcome, including the default outcome.
- **Bulk**: insert or update 200+ records via Data Loader/API in one batch. No "Too many SOQL queries" or DML limit
  errors, and every record gets the correct result, not just the first one.
- **Fault paths**: force a failure (for example a validation rule on the related record) and check that the fault path runs,
  the user sees a friendly message, and the admin/fault email is received.
- **Run context**: for screen and autolaunched flows, verify the run mode. A user without FLS on a field should
  not be able to see or set it through the flow, unless the design deliberately uses system context. Document that decision.
- **Recursion and ordering**: two flows on the same object and event. Check the trigger order setting and that each flow's
  outcome holds when both run.
- **Scheduled paths**: the time-based action fires at the right offset, and it is cancelled when the record no longer meets the criteria
  (if configured). Tests may need short offsets in a sandbox or a manual run.
- Flow Builder's debug and Flow Tests (for record-triggered flows) support repeatable checks. Confirm the
  supported flow types in your release.

## 11. Approval processes

Classic approval processes cover entry criteria, initial submission actions, ordered steps with step criteria, the approver
(a user, the manager field, a related user field, or a queue), approve/reject/recall actions, final actions, record
locking, delegated approvers, and email approval responses (if enabled). Newer releases also offer flow-based
approval orchestration. **Confirm which mechanism the org uses.**

**Test scenarios**
- Entry criteria: a record that doesn't meet them shows the "no applicable approval process" error on submit.
- Each step, approved and rejected. Final approval and final rejection actions (field updates, status, emails).
- **Record lock**: after submission, the submitter can't edit the record and the approver/admin can, according to the
  setting. Check that an integration or flow update on a locked record fails or succeeds as intended.
- Recall by the submitter (if allowed), which unlocks the record and runs the recall actions.
- Approver resolution: the manager field is blank, which means a failure or fallback. With a queue approver, any member can approve.
- Delegated approver receives the request. Approval via email reply ("APPROVE"/"REJECT") works if enabled.
- Re-submission after rejection follows the expected path.
- Approval history related list shows the correct steps, actors, and comments.

## 12. Diagnosing "why can't user X…"

Walk the layers in this order and stop at the first one that blocks. In your answer, give the exact Setup path for
each check.

1. **User and licence**: is the user active, on the right licence, and do they have the needed feature or permission set licence?
2. **Object permission**: in the user's access summary or on the profile/PS, does the user have Read/Edit on the object?
3. **FLS**: is the field readable or editable for this user (Field Accessibility, or the field → Set Field-Level Security)?
4. **Record access**: open the record → Sharing / Sharing Hierarchy, and check OWD, owner, role, sharing
   rules, teams, and queue.
5. **Record type and layout**: is the record type available, and is the field on the layout or visible in Dynamic Forms?
6. **Locks and logic**: is the record locked by an approval, or is a validation rule or flow blocking the save? Reproduce the
   save and read the exact error. A debug log for the user helps.
7. **Release or package specifics**: CPQ or other managed packages add their own permission sets and
   object-level rules. Check them.

## 13. Common defects checklist

- A field is hidden by the layout only and still visible in reports, list views, or the API.
- FLS is granted on the profile but the new field was not added to the permission set that the persona actually uses.
- A new custom object is deployed without a tab or object permissions for any non-admin persona.
- The permission set group shows "Updating" or "Failed" after a deployment, so the permissions are not applied.
- A criteria-based sharing rule depends on a field the integration populates *after* insert, so the record is briefly
  invisible to the target group.
- A validation rule blocks the integration user because the bypass permission is not assigned.
- A validation rule uses `ISCHANGED` on create (it is always FALSE there) and misses new records.
- A before-save flow and a validation rule disagree: the flow sets a value that the rule then rejects.
- A record-triggered flow is not bulk-safe, so Data Loader loads fail beyond ~200 records with limit errors.
- A screen flow running in system context lets a user edit a read-only field.
- Approval record lock prevents an integration update. The error surfaces only in the integration logs.
- Picklist values are added to the field but not to the record type, so users can't pick the new value.
- A role move or owner change leaves stale manual shares, or removes access that users relied on.
- A test was signed off as System Administrator, so every security case passed incorrectly.
- Two personas share a profile, and the profile grants the field access that only one of them should have. A muting
  permission set in a PSG can't take it away, so the access must come from the persona-specific PS/PSG instead.
- A sharing rule was chosen for "see all records", so opportunities marked Private stay invisible.
- A layout marks the field Read-Only, so the persona who is *supposed* to edit it can't, even with FLS Edit.
- A dashboard running as a manager exposes a hidden field's values to reps.

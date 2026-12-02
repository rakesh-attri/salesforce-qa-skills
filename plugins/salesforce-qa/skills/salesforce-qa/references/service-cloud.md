# Service Cloud: Processes, Objects, and Test Scenarios

Pair this file with `admin-and-security.md` for queue/record access, record types (support processes), validation
rules, and Flows.

## Contents
1. [Key objects](#1-key-objects)
2. [Case creation channels](#2-case-creation-channels)
3. [Assignment, auto-response, escalation, queues](#3-assignment-auto-response-escalation-queues)
4. [Omni-Channel routing](#4-omni-channel-routing)
5. [Case lifecycle and the Service Console](#5-case-lifecycle-and-the-service-console)
6. [Entitlements, milestones, business hours (SLAs)](#6-entitlements-milestones-business-hours-slas)
7. [Knowledge](#7-knowledge)
8. [Self-service and messaging channels](#8-self-service-and-messaging-channels)
9. [End-to-end scenarios](#9-end-to-end-scenarios)
10. [Common defects](#10-common-defects)

---

## 1. Key objects

| Object (API) | Notes for testers |
|---|---|
| Case | Status values come from the **Support Process** for the record type. Some status values are flagged *Closed*. |
| EmailMessage | Emails on a case (inbound/outbound). Threading links replies to the case. |
| CaseComment | Internal or public ("Published") comments. Public comments are visible to customers in Experience Cloud. |
| Entitlement, EntitlementProcess (SlaProcess), CaseMilestone, MilestoneType, BusinessHours | SLA engine. |
| ServiceContract, ContractLineItem, Asset | What the customer is entitled to. |
| Knowledge__kav (name varies by org) | Lightning Knowledge article versions. Data categories control visibility. |
| Group (Queue), QueueSobject | Queues and the objects they can own. |
| ServiceChannel, ServicePresenceStatus, PresenceUserConfig, QueueRoutingConfig, AgentWork, PendingServiceRouting | Omni-Channel. |
| CaseTeamMember, CaseTeamRole | Per-case access and roles. |

## 2. Case creation channels

- **Email-to-Case** (or On-Demand Email-to-Case): routing addresses map inbound email to case fields (origin,
  priority, record type, owner/queue). Replies are **threaded** onto the existing case. The threading mechanism
  (header-based and/or token-based) has changed across releases, so **confirm which threading the org uses**.
  The contact is associated by matching the sender's email address against contacts. When several contacts share the
  address, association may be skipped, so confirm the behaviour in the org.
- **Web-to-Case**: an HTML form posts to Salesforce. A daily limit applies, so confirm the current figure. The case
  assignment rule and the auto-response rule apply.
- **Manual / console**: agents create cases from the console, phone/voice, or quick actions on Account/Contact.
- **Experience Cloud**: customers create cases in a help center.
- **API/integrations** and **messaging channels** (section 8).

**Test scenarios**
- Inbound email to each routing address: the case is created with the expected Origin, Record Type, Priority, and owner/queue.
  The email body and attachments are stored on the case.
- Reply to the agent's outbound email: the reply threads onto the **same** case and does not create a new one. Test replies
  from a different mailbox, a forwarded email, a changed subject line, and an email with the thread token or headers removed.
- A known contact's email maps to the Contact and Account. An unknown sender creates a case without a contact (and,
  if configured, automation creates a contact). Duplicate contacts with the same email: verify what happens.
- Large or many attachments, inline images, HTML-only emails, and non-English character sets.
- Mail loops: the auto-response sent to a mailbox that auto-replies doesn't create infinite cases. Check loop protection and
  any custom rules.
- Web-to-Case: required fields, validation rule rejection (the admin is notified), and spam/honeypot handling if the
  form has any.

## 3. Assignment, auto-response, escalation, queues

- **Case assignment rules**: one active rule. Entries are evaluated in order, and the first match wins. Unmatched cases go to the default case owner
  (Support Settings). The UI and API trigger it the same way as lead assignment (see `sales-cloud.md` §2).
- **Auto-response rules**: one active rule for cases. Entries are evaluated in order, and they send a template to the contact or web
  email.
- **Escalation rules**: one active rule. Each entry has criteria, the business hours setting, and one or more escalation
  actions ("Age Over" N hours) that can reassign the case and notify. Escalated cases get *IsEscalated* = true.
  Escalation timing uses the case's or the rule's business hours, as configured.
- **Queues**: members (users, roles, groups) see queue-owned cases. Queue email notification is optional.

**Test scenarios**
- Each assignment entry: match, first-match-wins, and no-match.
- Auto-response sends the correct template per entry. It does not send for agent-created cases, if that's the design.
- Escalation: the case reaches "Age Over" within business hours and escalates exactly then (allow for the escalation
  evaluation interval). It does **not** escalate outside business hours if those are configured. A case that is closed or
  modified (depending on the "ignore" settings) before the age threshold doesn't escalate. Use a sandbox with short thresholds.
- Queue membership: a member can see the queue list view and take ownership with "Accept". A non-member can't see the
  cases under Private OWD.

## 4. Omni-Channel routing

**How it works**: work items (cases, chats/messaging sessions, leads, custom objects) are pushed to agents based on
**routing configurations** linked to queues (priority, routing model such as least active or most available,
and units of capacity), **service channels**, **presence statuses** (which channels an agent is available for), and
**presence configurations** (agent capacity, decline/timeout behaviour). **Skills-based routing** and
**Omni-Channel Flows** route on attributes. **Omni Supervisor** shows agent and queue state. Status-based vs.
tab-based capacity models exist. **Confirm which the org uses.**

**Test scenarios**
- An available agent with free capacity receives the pushed work. An agent at capacity does not. Capacity frees up when the
  work is closed (or the tab is closed, under the tab-based model).
- Priority: a higher-priority queue's item is pushed before a lower-priority one.
- Routing model: with two available agents, the item goes to the least active or most available agent, as configured.
- Skills: an item that needs skill X + language Y goes only to agents with both. With no match, check the fallback or timeout behaviour.
- Decline and push timeout: the item is re-routed after a decline or timeout. Decline reasons are captured if required.
- Presence: an agent in Busy/Away receives nothing. Logout returns the item to the queue.
- Supervisor view: the item and agent states are accurate. Transfers between agents and queues work.
- Agents' access: an agent can open the pushed case even when it's queue-owned. On accept, ownership changes as designed.

## 5. Case lifecycle and the Service Console

**Test scenarios**
- Status transitions per Support Process (record type). Closed statuses set *IsClosed*. Close Case layout fields are required
  as configured. Reopening a case (a customer reply to a closed case) follows the design, which is often a flow.
- Case Feed and console: quick actions (email, log a call, change status) work. Email templates and letterheads
  render. Merge fields resolve.
- **Macros**: each macro's steps run in order on the correct case, and multi-record (bulk) macros behave as configured.
  Macros containing irreversible actions, such as sending email, are flagged. Personas without macro permissions can't run them.
- Quick Text inserts the correct text with merge fields.
- Case Teams: members get the role's access, and predefined teams auto-add if configured.
- Case Comments: public comments are visible in the customer portal. Private ones are not.
- Merge Cases (if enabled): the master keeps the selected values, and emails/comments/attachments move. Confirm the limits and
  behaviour in the org.
- Parent/child cases and roll-up behaviour, if used.

## 6. Entitlements, milestones, business hours (SLAs)

**How it works**: an **Entitlement** (on an Account, Asset, or Service Contract) points to an **Entitlement Process**,
which has versions and ordered **milestones** (for example First Response and Resolution). Each milestone has criteria, a time limit, and
**success / warning / violation actions** at time triggers. When the case's entitlement is set and the criteria match, a
**CaseMilestone** is created with a Target Date calculated using the **business hours** (from the entitlement process,
the milestone, or the case, depending on configuration). Milestones are **completed** by setting the completion date,
usually through flow/Apex automation (for example on first outbound email, or on case close). Cases can be **stopped**
(the *IsStopped* field) to pause milestone clocks, if enabled. Recurrence types (no recurrence / independent /
sequential) control repeating milestones.

Entitlement assignment to a case isn't automatic in every setup. Many orgs use a flow to look up the account's active
entitlement. **Confirm how the org populates Case.EntitlementId.**

**Test scenarios**
- **Target date math**: business hours 09:00–17:00 Mon–Fri in a specific time zone, an 8 business-hour resolution SLA, and a
  case created Friday 15:00 → target Monday 15:00. Test a case created before opening, after closing, on a weekend,
  and on a **holiday** (Holidays linked to the business hours), plus the agent's and the customer's time zones vs. the business
  hours time zone, and DST changeover weeks.
- Entitlement selection: a case for an account with an active entitlement gets it (via automation). Expired or inactive
  entitlements are not used. With multiple entitlements, check which one wins per the design.
- Milestone creation: criteria match, so the milestone is created. Changing priority mid-case (if criteria use priority) creates or
  changes milestones per the design and the entitlement process version.
- **Completion**: the first public response (email or public comment) completes First Response. Closing the case completes
  Resolution. A milestone completed after the target is marked violated, with the actual elapsed time.
- **What must *not* count as a first response**: the auto-response acknowledgement, system/alert emails, internal emails
  or forwards, and internal (non-public) comments. Also test emails that reach "sent" by an **update** rather than an
  insert. A draft saved and sent later, or a scheduled send, is easy to miss if the completion automation only runs
  on EmailMessage insert. Test replies sent **outside Salesforce** too, for example from Outlook without the integration
  logging them, which never complete the milestone.
- **Warning timing**: compute the expected warning time in business hours, especially when the warning crosses close of
  business. For example, with business hours of 08:00–17:00, a 2-hour SLA, and a case created at 16:00, 75% = 90 business
  minutes. That is 60 minutes today plus 30 minutes tomorrow, so the warning is at 08:30 the next business day and the target is 09:00.
  Whether milestone time triggers count business hours or clock time is a platform detail, so **confirm in your org**
  with one live boundary case before trusting the rest.
- **Testing the clock without waiting**: compute the expected targets independently (by hand, or with anonymous Apex
  `BusinessHours.add(...)` against the org's business hours), use short-SLA test entitlement processes in the sandbox only,
  and run a few cases live at real boundaries. In a sandbox, moving a case's entitlement process start time
  (`SlaStartDate`) into the past makes warnings and violations come due sooner. Confirm that the field is editable and that
  targets recalculate in your org. Never let a test-only entitlement process reach production.
- **Actions**: the warning action fires at its time trigger (for example 75% elapsed). The violation action fires at the target.
  The success action fires on on-time completion. Check the notifications, field updates, and reassignments.
- Pause: setting *Stopped* pauses the clock, and resuming extends the target by the stopped duration. Confirm the feature is enabled.
- Entitlement process versioning: a new version applies to new cases. Existing cases keep the old version unless
  updated.
- Reporting: Case Milestone reports show violations by team and period correctly.
- **Holiday data**: holidays must be loaded *and* linked to the business hours record, for the whole test window. That
  includes next year's holidays when the window crosses year end, and festivals whose dates move each year. Missing
  holidays are silently treated as working days.
- **Go-live / backfill**: if entitlements are attached to cases that are already open, milestones are calculated from the
  original start time. Many cases may be violated immediately, triggering a flood of violation actions (reassignments and
  emails). Test the cutover plan explicitly. A common mitigation is to set the backfilled cases' SLA start time to the
  go-live time. Confirm the approach with the business.
- **Sandbox email**: email deliverability in a sandbox is often "System email only", so warning/violation emails and
  Email-to-Case replies silently don't arrive. Check Setup → Deliverability before testing, and verify the Email-to-Case
  routing address in the sandbox.
- **Queue-owned cases**: "notify the owner's manager / team lead" has no recipient while a queue owns the case. Agree on the
  intended recipient.

## 7. Knowledge

**How it works** (Lightning Knowledge): articles are records with **record types**. Each article has **versions** (Draft →
Published → Archived) and optional translations. **Data categories** and category group visibility (by role,
profile, or permission set) control which articles users can see. **Channels** (internal app, customer, partner,
public knowledge base) control where an article is published. Article actions (publish, archive, edit) are
controlled by Knowledge user permissions and, optionally, by approval processes.

**Test scenarios**
- Create → submit for approval (if used) → publish. Only the published version is visible to agents and customers.
- Edit a published article: a new draft is created, and the published version stays live until the new version is published.
- Data category visibility: an agent without visibility on category X can't find X's articles in search or in the
  Knowledge component. Same for the customer portal.
- Channel flags: an article not flagged for Customer doesn't appear in the help center.
- Attach an article to a case, and insert an article into an email. The link or content is correct for the external audience.
- Search: keywords, synonyms (if configured), and promoted search terms return the expected articles.
- Translations: the language-specific version is shown per user/site language.

## 8. Self-service and messaging channels

- **Experience Cloud help center**: customer users create cases and see only their own and their account's cases (per
  sharing sets and external OWD). Public comments are visible, and private ones are not. Knowledge is visible per channel and category.
- **Messaging** (for example Messaging for In-App and Web, and enhanced channels such as SMS/WhatsApp, where licensed): sessions
  route through Omni-Channel, conversations are linked to cases or contacts per the design, and the pre-chat form fields map correctly.
  Legacy Chat has been retired in favour of Messaging in recent releases. **Confirm which channels and features the org
  actually has.**
- **Service Cloud Voice / CTI** (if used): an inbound call pops the correct contact/case, the call is logged, and the transcript is attached as
  configured.

## 9. End-to-end scenarios

1. **Email to resolution with SLA**: a customer emails the support address → case created → entitlement populated → First
   Response and Resolution milestones created → Omni-Channel pushes to an available agent → the agent replies (First Response
   completed on time) → the customer replies (threaded) → the agent uses a Knowledge article and a macro → the case is closed (Resolution
   completed) → the auto survey/notification is sent, if configured.
2. **SLA breach path**: the same case with no agent response → the warning action at its time trigger (notify team lead) → the
   violation at the target (escalation reassignment) → reports show the violation.
3. **After-hours case**: created Saturday → the target is calculated from Monday's business hours start → no escalation over the
   weekend.
4. **Portal case**: a customer creates a case in the help center → sees it in "My Cases" → the agent adds public and private comments
   → the customer sees only the public one → the customer closes the case, if allowed.
5. **Bulk/integration**: 500 cases are created via the API from a monitoring tool → assignment rules (via header) and entitlement
   automation work in bulk, with no flow limit errors and no duplicate cases.

## 10. Common defects

- Replies create new cases instead of threading (the thread token or headers are stripped by the customer's mail system, or a
  threading setting changed).
- The auto-response goes to internal or agent-created cases, or causes a mail loop with another auto-responder.
- Escalations fire outside business hours, or after the case was already closed.
- Milestone target dates are wrong because of a business hours time zone vs. user time zone mismatch, or holidays not linked.
- First Response is never completed because the completion automation only listens for email and not for public comments (or
  the reverse).
- The entitlement is not populated on cases created via the API or the portal, so no milestones are created.
- Omni-Channel capacity is not released (the tab-based model and agents never close tabs), so agents stop receiving work.
- A skills-based routing item with no matching agent waits forever because no fallback is configured.
- Knowledge articles are visible to customers because the channel flag or data category visibility is wrong.
- Private case comments are exposed in the portal through a custom component or a flow running in system context.
- Queue members can't see cases because the queue doesn't include the Case object, or the members were not added.
- First Response completes on the auto-response email, or never completes because the agent's draft was sent via an update.
- Next year's holidays are not loaded, so SLAs count a public holiday as a working day.
- The violation action reassigns a case that is already closed, or takes a case back from the escalations agent who already picked it up.
- A validation rule on Case blocks the violation action's field update or reassignment, and it fails silently.

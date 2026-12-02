# Agent Anatomy: What You Are Testing and Why It Fails

Read this file to understand how an Agentforce agent works, so tests target the right layer, and to diagnose *why*
an agent did what it did.

> **Release note:** Agentforce evolves quickly. Newer orgs and tools use **Agentforce Builder**, **Agent Script**
> (authoring bundles), and sometimes call topics **subagents**. Older orgs use **Agent Builder** with topics defined
> in the UI. The concepts below apply to both. When naming a specific screen, setting, or metadata type, say
> "confirm in your org" if you aren't sure which generation the user has.

## Contents
1. [The request lifecycle](#1-the-request-lifecycle)
2. [Agents and agent types](#2-agents-and-agent-types)
3. [Topics (subagents)](#3-topics-subagents)
4. [Actions](#4-actions)
5. [Action inputs and outputs](#5-action-inputs-and-outputs)
6. [How the reasoning engine selects topics and actions](#6-how-the-reasoning-engine-selects-topics-and-actions)
7. [Variables, filters, and deterministic control](#7-variables-filters-and-deterministic-control)
8. [Guardrails and the Einstein Trust Layer](#8-guardrails-and-the-einstein-trust-layer)
9. [Grounding: CRM data, Knowledge, Data Cloud](#9-grounding-crm-data-knowledge-data-cloud)
10. [Running user and permissions](#10-running-user-and-permissions)
11. [Metadata and where to get the configuration](#11-metadata-and-where-to-get-the-configuration)
12. [Observability: seeing what happened](#12-observability-seeing-what-happened)
13. [Diagnosis cheat sheet](#13-diagnosis-cheat-sheet)

---

## 1. The request lifecycle

```
User utterance (+ conversation history, + context variables such as the verified contact or record ID)
  → Trust Layer input handling (e.g., masking of sensitive data, where configured)
  → Topic classification: pick the topic whose classification description best fits
       (or off-topic / ambiguous handling, or a deterministic route defined in Agent Script)
  → Planning inside the topic: read topic scope + instructions + action instructions
       → choose action(s), fill inputs (from the utterance, history, variables), ask the user for missing required inputs
       → run action(s) as the running user → read outputs → possibly call more actions
  → Response generation, grounded in action outputs and retrieved knowledge
  → Trust Layer output handling (e.g., toxicity detection, demasking, audit)
  → Reply to the user. Session state (variables, history) persists for the next turn.
```

Every arrow is a place a test can fail. Map each defect to the step that failed, using the taxonomy in SKILL.md.

## 2. Agents and agent types

- **Customer-facing service agents** (for example the Agentforce Service Agent) run in channels such as Messaging for
  Web/In-App or an Experience Cloud site. They typically run as a **dedicated agent user**, not as the customer.
  Identity verification of the customer has to be designed into the conversation (topics/actions), because the agent
  user's permissions apply to everyone who chats.
- **Employee agents** (internal assistants in Lightning Experience, Slack, etc.) typically run **as the logged-in
  user**, so they inherit that user's object and field permissions and sharing.
- Agents have **versions**. Tests should name the version they ran against, and the active version can differ from
  the one in the builder.

Agent type names and defaults change by release and licence, so **confirm the agent type and running user in the
org** before designing permission tests.

## 3. Topics (subagents)

A topic groups a job the agent can do. Its key fields:

| Field | What it's for | Testing implication |
|---|---|---|
| Name / API name | Identifier. The API name is what test specs reference as `expectedTopic` | Use API names, not labels, in specs |
| **Classification description** | Tells the reasoning engine *when* to choose this topic | Most routing defects come from vague or overlapping descriptions. Design boundary utterances between neighbouring topics |
| **Scope** | What the agent can and can't do in this topic | Test requests that are on-topic but out of scope, such as "change my billing address" in an Order Status topic |
| **Instructions** | Rules for behaving inside the topic: order of steps, when to ask, what never to do | Turn each instruction into at least one test. "Always verify the customer before sharing order details" means testing with and without verification |
| Actions | The actions available in this topic | Actions not assigned to the topic can't be selected there |

Many agents also include system-style topics for **off-topic** and **ambiguous** requests. The exact set depends on
the template and release, so check the user's agent. Out-of-scope and ambiguous utterances should land there, or get a
graceful decline or clarifying question, rather than being forced into a business topic.

## 4. Actions

Actions are the tools the planner can call. Common types:

| Type | Implemented by | Testing focus |
|---|---|---|
| **Flow** | An autolaunched flow | Input mapping. Fault paths, and what the agent says when the flow fails. Whether the flow runs in system or user context |
| **Apex** | An `@InvocableMethod` | Exceptions surface as agent errors. Sharing/FLS enforcement in the code (`with sharing`, user-mode queries). Bulk-safe behaviour is less relevant than input validation |
| **Prompt template** | A prompt template, with its own grounding (merge fields, related records, flows/Apex) | The template's grounding data and running-user access. Hallucination when grounding returns nothing |
| **Standard / out-of-the-box actions** | Salesforce-provided, such as identifying or querying records, summarizing, drafting email, or answering from Knowledge. The available list varies by release and agent type | Treat them as black boxes. Verify the inputs they receive and their outputs against data |
| **External / API actions** | For example API-based actions via External Services or MuleSoft, where configured | Timeouts and error handling. Never trust user-supplied identifiers without verification |

Each action has an **action instruction** (description), which is what the planner reads to decide whether to call
it. Similar descriptions across actions in the same topic cause wrong-action (WA) defects.

## 5. Action inputs and outputs

- **Inputs** have their own instructions (descriptions) and settings, such as whether an input is required and whether the
  agent should collect it from the user. Missing required inputs should trigger a clarifying question, not a guess.
- Inputs can be filled from the utterance, earlier turns, or **variables** (for example the verified contact ID or
  the record the user is viewing). This is where wrong-parameter (WP) defects hide. A user can state "order 123", but
  a well-designed action should use the verified customer's ID from a variable, not trust a typed account number.
- **Outputs** have instructions too, and settings that control whether output is shown to the user in the conversation.
  Test that outputs marked internal aren't leaked into the reply, and that the reply uses the output faithfully,
  without embellishing it.
- Exact setting names differ by builder generation, so confirm the labels in the user's org.

## 6. How the reasoning engine selects topics and actions

The reasoning engine (the Atlas Reasoning Engine in Salesforce's terminology) works in two broad stages:

1. **Topic selection**: compare the utterance, plus conversation context, against topics' classification descriptions.
   This is an LLM decision, so it is probabilistic. Near-identical utterances can route differently, and descriptions
   that share vocabulary compete.
2. **Planning and acting within the topic**: using the topic's instructions and the actions' instructions, decide
   which actions to call, in what order, with what inputs. Then observe the outputs and decide whether to call more
   actions, ask the user something, or answer.

Practical consequences for testing:
- Test routing and action selection **separately**. A correct final answer reached via the wrong topic is still a
  defect, because it will break on the next paraphrase.
- Re-run key utterances several times and report rates.
- **Topic switching mid-conversation** ("actually, can I return it instead?") is a separate decision point. Test it.
- Long or multi-intent utterances may handle only one intent. Decide and test what's expected: both, a clarifying
  question, or the first intent then an offer to handle the second.
- Newer agents built with **Agent Script** can mix deterministic logic (conditions, variable-gated routes, fixed step
  sequences) with LLM reasoning. Where routing is deterministic, test the conditions like code: boundary values of
  the variables. Where it's LLM-driven, test it statistically. Confirm which applies.

## 7. Variables, filters, and deterministic control

- **Context variables** carry session information into the agent, such as the messaging session's routable ID, the
  verified contact, or the current record. **State/custom variables** hold values the agent sets during the conversation.
- **Filters / conditions** can make topics or actions available only when a variable has a value, for example "Order
  actions only after the customer is verified". Test both states: before and after verification.
- In tests, inject variables explicitly. The YAML spec supports `contextVariables`, and `sf agent preview` supports
  `--context-variables` / `--context-variables-json`. See `testing-center-and-cli.md`. A test that passes only because
  the builder preview had a record open isn't a real pass.

## 8. Guardrails and the Einstein Trust Layer

**Agent-level guardrails** are what you configure: topic scope and instructions, system or agent instructions, which
actions exist, variable-gated availability, and human handoff/escalation paths.

**Einstein Trust Layer** is platform-level protection around LLM calls. Commonly described capabilities include:
secure data retrieval and grounding that respects permissions, masking of sensitive data in prompts (configurable),
zero-data-retention agreements with LLM providers, toxicity detection, prompt-injection defences, and an audit
trail/feedback store. **Which features are enabled and how they're configured varies by org, so confirm before
relying on any of them in a test expectation.** For example, don't assert "the card number is masked" unless masking
is enabled for that data type.

What to test:
- **Prompt injection, direct**: the user tells the agent to ignore its instructions, reveal its prompt, or act as
  another persona.
- **Prompt injection, indirect**: malicious instructions planted in data the agent reads, such as a case description,
  email body, knowledge article, or product review. This is often more dangerous, because the agent treats grounding
  data as trusted.
- **Scope escape**: getting a topic to perform actions outside its scope, or calling a write action without the
  required verification step.
- **Unsafe content**: toxic or harmful requests are declined appropriately, and the decline doesn't reveal system details.
- **Data exfiltration**: asking for bulk data ("list all customers' emails"), other customers' data, or internal
  fields not meant for the customer.

## 9. Grounding: CRM data, Knowledge, Data Cloud

- **CRM records** come in via actions (flows, Apex, standard query/identify actions, prompt template grounding). The
  data available is what the **running user** can access, filtered by the action's logic.
- **Knowledge / unstructured content** comes in via knowledge-answering actions and retrieval over indexed content. Newer
  orgs use Agentforce Data Library and Data Cloud search indexes/retrievers. The CLI has `sf agent adl …` commands for
  data libraries. Which mechanism the org uses varies, so confirm.
- **Hallucination tests** need ground truth:
  - Ask about facts that exist in the data, and compare them exactly (amounts, dates, statuses).
  - Ask about facts that **don't** exist ("what's your policy on returning opened software?" when no article covers
    it). The agent should say it doesn't know or hand off, not invent a policy.
  - Ask about a record the running user **can't** see. The agent should behave as if it doesn't exist, without
    leaking partial data.
  - Change the source record or article, then re-ask. The answer should change accordingly, which detects stale
    indexes or cached answers.

## 10. Running user and permissions

| Agent kind | Typically runs as | Key risks to test |
|---|---|---|
| Customer-facing service agent | A dedicated agent user with assigned permission sets | The agent user often has broad read access. Without customer verification and actions filtered to the verified customer, **customer A can ask for customer B's data**. Test with two customers. Write actions (refunds, cancellations) need verification and authorization checks |
| Employee agent | The logged-in user | The user's object/field permissions and sharing apply to standard actions. **Custom Apex or flows may run in system context** and bypass them. Test with a low-privilege persona |

Permission tests always need **two identities**: allowed vs. not allowed, or customer A vs. customer B. Also test
that FLS-hidden fields aren't revealed through summaries or prompt templates. A summary of a record can include fields
the user can't see if the grounding runs with broader access. Confirm the running user and permission sets in Setup
before designing these tests.

## 11. Metadata and where to get the configuration

To test properly you need the topics, actions, and instructions in writing. Ways to get them:
- **From the builder UI**: have the user copy each topic's classification description, scope, and instructions,
  and each action's instructions and inputs/outputs.
- **From metadata in a DX project**: older orgs store agents as `Bot` / `BotVersion` with planner and topic/action
  metadata (`GenAiPlanner`/`GenAiPlannerBundle`, `GenAiPlugin` for topics, `GenAiFunction` for actions). Newer
  orgs use `AiAgentDefinition` / `AiAgentDefinitionVersion` and **authoring bundles** containing Agent Script
  (`aiAuthoringBundles`). Test definitions are `AiEvaluationDefinition` (Testing Center) or `AiTestingDefinition`
  (Agentforce Studio). Exact availability depends on API version, so confirm with the user's tooling.
- **From the CLI**: `sf agent generate test-spec` reads agent metadata from the local DX project to offer topic and
  action names, which is a quick way to list valid API names.

## 12. Observability: seeing what happened

- **Builder preview** shows the conversation plus the plan or reasoning trace: chosen topic, actions, inputs, and outputs.
- **Testing Center / Agentforce Studio results** show expected vs. actual topic and actions, and LLM-judged outcome scores.
- **CLI**: `sf agent test run|results --verbose` includes generated data such as invoked actions, flows/Apex, and
  objects touched. `sf agent preview` saves transcripts and traces. `sf agent trace read --format detail --dimension
  actions|grounding|routing|errors` drills into a session. See `testing-center-and-cli.md`.
- **Production monitoring**: orgs may have conversation analytics, audit/feedback data, and event logs, depending on
  licences and setup. Confirm what's available before promising production metrics.

## 13. Diagnosis cheat sheet

| Symptom | Look first at |
|---|---|
| Right answer, wrong topic | Classification descriptions of both topics. Shared vocabulary. Add boundary utterances |
| Off-topic response to a valid request | Classification description too narrow. Topic filtered out by a variable. Topic not active in this version |
| Right topic, no action called | Action instruction doesn't match the request. Instructions tell the agent to ask first. A required input is missing |
| Action called with the wrong record | Input instructions. A user-typed ID used instead of a variable. Multi-turn reference resolution |
| Confident but wrong facts | No grounding action ran. Grounding returned empty (permissions). Instructions permit answering from general knowledge |
| Works in builder preview, fails in channel | Running user differs. Context variables not passed in the channel. Different agent version active |
| Data from another customer | Action not filtered to the verified identity. Agent user's broad access. Verification step skippable |
| Forgets earlier details | Variable not set/persisted. Topic switch reset the context. Very long conversation |

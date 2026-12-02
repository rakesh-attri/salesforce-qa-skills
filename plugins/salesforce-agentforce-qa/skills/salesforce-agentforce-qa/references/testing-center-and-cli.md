# Testing in Builder, Testing Center / Agentforce Studio, and the CLI

Read this file when choosing where to run tests, or when writing CLI commands and YAML test specs.

> **Source and currency:** CLI commands, flags, YAML fields, metrics, and scorer names below were taken from the
> Salesforce CLI agent plugin (`@salesforce/plugin-agent` README, v2.4.1) and the `@salesforce/agents` library
> source (December 2026). The CLI changes often. Tell the user to confirm with `sf agent <command> --help` on their
> installed version, and don't add flags or fields that aren't listed here. UI labels in the org (Testing Center,
> Agentforce Studio, Agent/Agentforce Builder) vary by release, so say "confirm in your org" when describing screens.

## Contents
1. [Choosing the channel](#1-choosing-the-channel)
2. [Builder preview (exploratory)](#2-builder-preview-exploratory)
3. [Testing Center and Agentforce Studio (batch, in the org)](#3-testing-center-and-agentforce-studio-batch-in-the-org)
4. [CLI: commands and workflow](#4-cli-commands-and-workflow)
5. [YAML test spec: Testing Center format (AiEvaluationDefinition)](#5-yaml-test-spec-testing-center-format-aievaluationdefinition)
6. [YAML test spec: Agentforce Studio format (AiTestingDefinition)](#6-yaml-test-spec-agentforce-studio-format-aitestingdefinition)
7. [Programmatic preview and traces](#7-programmatic-preview-and-traces)
8. [CI/CD and handling non-determinism](#8-cicd-and-handling-non-determinism)
9. [Gotchas](#9-gotchas)

---

## 1. Choosing the channel

| Need | Use |
|---|---|
| Explore behaviour, debug one conversation, see the plan trace | Builder preview, or `sf agent preview` |
| Run tens to hundreds of single-turn cases against a published agent, with topic/action/outcome assertions | Testing Center (legacy) or Agentforce Studio testing, created in the UI or via `sf agent test create` |
| Repeatable runs from source control, CI gates, JUnit output | `sf agent test run` with `--result-format junit` |
| Richer evaluators (semantic similarity, string/numeric assertions, routing, LLM ratings) from a spec or JSON | `sf agent test run-eval` |
| Scripted multi-turn conversations with traces | `sf agent preview start` / `send` / `end`, then `sf agent trace read` |
| Testing an agent still being authored in Agent Script, before actions exist | `sf agent preview --authoring-bundle …` in simulated mode (actions mocked by AI) |

Test runs and previews call LLMs and may consume the org's AI usage allowance. Mention this to the user when proposing
large suites or many repeated runs, and confirm their limits.

## 2. Builder preview (exploratory)

- The builder's preview panel lets you chat with the agent and see the plan/reasoning: chosen topic, actions, inputs, and outputs.
- Set context variables before sending a message to simulate channel context, such as a verified contact or record ID.
  Otherwise, results won't match production.
- Newer builders working from Agent Script can preview with **simulated** actions (AI-mocked) or **live** actions. A
  simulated pass doesn't prove the real flow or Apex works. Re-test live before sign-off.
- Builder preview is good for discovery and debugging, but it isn't a regression suite. Capture what you learn as test cases.

## 3. Testing Center and Agentforce Studio (batch, in the org)

- **Testing Center** (legacy runner) stores a test as **`AiEvaluationDefinition`** metadata.
- **Agentforce Studio** testing (the newer runner, called "NGT" in the CLI source) stores a test as **`AiTestingDefinition`**
  metadata and uses named **scorers**.
- Both can be authored in the UI or created from a YAML spec via the CLI (`sf agent test create`). The CLI
  auto-detects the runner from the org, or you set it with `--test-runner testing-center|agentforce-studio`.
- **CSV upload in the UI**: Testing Center supports building a test from an uploaded CSV of test cases (utterance,
  expected topic, expected actions, expected response/outcome). **Download the template from the org and use its exact
  column headers.** Don't guess them, because they've changed between releases. Some releases can also AI-generate
  candidate test cases. Review them like any other test cases.
- Results show, per test case, expected vs. actual topic and actions, plus an LLM-judged outcome/response
  assessment and quality metrics. Treat the LLM-judged parts as signals that need human review for borderline cases.

## 4. CLI: commands and workflow

The commands live under `sf agent`. If they aren't available, the user may need the agent plugin (`sf plugins`
shows what's installed). Confirm with their setup.

**Core test workflow**

```bash
# 1. Generate a YAML test spec interactively from agent metadata in your DX project
sf agent generate test-spec                                   # legacy (Testing Center) spec by default
sf agent generate test-spec --test-runner agentforce-studio   # Agentforce Studio (NGT) spec
sf agent generate test-spec --from-definition \
  force-app/main/default/aiEvaluationDefinitions/My_Tests.aiEvaluationDefinition-meta.xml   # reverse: metadata → YAML

# 2. Create the test in the org from the spec (also retrieves the metadata into your project)
sf agent test create --spec specs/My_Agent-testSpec.yaml --api-name My_Agent_Test --target-org my-org
sf agent test create --spec specs/My_Agent-testSpec.yaml --api-name My_Agent_Test --preview   # show metadata, don't deploy

# 3. Run it
sf agent test list --target-org my-org
sf agent test run --api-name My_Agent_Test --wait 10 --target-org my-org
sf agent test run --api-name My_Agent_Test --wait 10 --result-format junit --output-dir ./test-results

# 4. Get results later or resume a long run
sf agent test resume --job-id <JOB_ID> --wait 10
sf agent test resume --use-most-recent --wait 10
sf agent test results --job-id <JOB_ID> --result-format json --output-dir ./test-results
```

Key flags, as documented:
- `sf agent generate test-spec`: `-f/--output-file` (default `specs/<AGENT_API_NAME>-testSpec.yaml`, or
  `…-ngtTestSpec.yaml` for Agentforce Studio), `-d/--from-definition`, `--force-overwrite`, `--test-runner`.
- `sf agent test create`: `--spec`, `--api-name`, `--preview`, `--force-overwrite`, `--test-runner`, `-o/--target-org`.
- `sf agent test run`: `-n/--api-name`, `-w/--wait` (minutes), `--result-format json|human|junit|tap`,
  `-d/--output-dir`, `--verbose`, `--test-runner`.
- `sf agent test resume`: `-i/--job-id` or `-r/--use-most-recent`, `-w/--wait`, `--result-format`, `-d/--output-dir`, `--verbose`.
- `sf agent test results`: `-i/--job-id`, `--result-format`, `-d/--output-dir`, `--verbose`. The README's examples
  also show `--use-most-recent` here, but the usage block doesn't list it, so check `--help`.
- `--verbose` adds **generated data**: invoked actions, the Apex classes or flows called, and objects touched, as JSON.
  Use it to debug failures, and to find JSONPath targets for custom evaluations.

**Rich evaluations**

```bash
sf agent test run-eval --spec specs/My_Agent-testSpec.yaml --target-org my-org
sf agent test run-eval --spec specs/My_Agent-testSpec.yaml --result-format junit --target-org my-org
sf agent test run-eval --spec specs/eval-payload.json --target-org my-org      # raw JSON payload
```

- `-s/--spec` (YAML or JSON, and accepts stdin), `-n/--api-name` (agent API name, inferred from `subjectName`),
  `--batch-size` (default 5, max 5), `--no-normalize`, `--result-format`.
- It reuses the same YAML spec as `agent test run`, including `contextVariables`. The documentation describes "more
  than 8 evaluator types", including routing assertions, action invocation checks, string/numeric assertions,
  semantic similarity, and LLM quality ratings.

## 5. YAML test spec: Testing Center format (AiEvaluationDefinition)

Top-level fields (from the library's `TestSpec` type):

| Field | Required | Meaning |
|---|---|---|
| `name` | yes | Test name |
| `description` | no | Free text |
| `subjectType` | yes | `AGENT` |
| `subjectName` | yes | Agent API name |
| `subjectVersion` | no | Agent version to test. Pin it for reproducible results |
| `testCases` | yes | List of test cases |

Test case fields (`TestCase` type):

| Field | Meaning |
|---|---|
| `utterance` | The user message for this test (the last turn when using history) |
| `expectedTopic` | Topic **API name** |
| `expectedActions` | List of action API names expected to run |
| `expectedOutcome` | Natural-language description of the expected outcome (LLM-judged) |
| `contextVariables` | List of `{ name, value }`, to inject session context such as `CaseId` or `RoutableId` |
| `conversationHistory` | Earlier turns: `{ role: user, message }` and `{ role: agent, message, topic }`. An optional `index` orders turns |
| `customEvaluations` | Deterministic checks on generated data (see below) |
| `metrics` | Quality metrics to compute: `completeness`, `coherence`, `conciseness`, `output_latency_milliseconds`. When omitted, the CLI applies all four |

**Custom evaluations**: compare a value from the run's generated data (addressed by JSONPath) with an expected value:

```yaml
customEvaluations:
  - label: Order status returned by action is Shipped
    name: string_comparison            # numeric_comparison when the expected value is a number
    parameters:
      - name: operator
        value: equals                  # equals | greater_than | greater_than_or_equal | less_than | less_than_or_equal
        isReference: false
      - name: actual
        value: $.<path-from-verbose-output>   # JSONPath into the run's generated data (must start with $)
        isReference: true
      - name: expected
        value: Shipped
        isReference: false
```

The JSONPath structure depends on the generated data your run returns. Run once with `--verbose`, inspect the JSON,
then write the path. Don't invent a path.

## 6. YAML test spec: Agentforce Studio format (AiTestingDefinition)

The Agentforce Studio ("NGT") spec uses **inputs + scorers** instead of expected-* fields:

```yaml
name: Returns_Checkout_Tests
description: Returns topic regression
subjectType: AGENT          # PROMPT is also supported, for prompt-template tests
subjectName: Returns_Agent
subjectVersion: "3"         # optional
testCases:
  - inputs:
      - utterance: "I want to return the jacket from order 00012345"
        contextVariables:
          - name: VerifiedContactId
            value: 003XXXXXXXXXXXXXXX
        conversationHistory:
          - role: user
            message: "Hi"
          - role: agent
            message: "Hi! How can I help?"
            topic: Greeting
    scorers:
      - name: topic_sequence_match
        expected: Returns
      - name: action_sequence_match
        expected: "['Verify_Customer','Create_Return']"
      - name: response_match
        expected: "Agent confirms the return was created and gives a return number."
      - name: coherence
```

Scorer catalog (from the library's `NgtScorerCatalog`):

| Scorer | Needs `expected` | Grade | Notes |
|---|---|---|---|
| `topic_sequence_match` | yes | pass/fail | Topic API name (the DeveloperName of the topic) |
| `action_sequence_match` | yes | pass/fail | One action API name, or a Python-list-style string for several: `['Verify_Customer','Get_Order_Status']` |
| `agent_handoff_match` | yes | pass/fail | Target agent's DeveloperName (not label) |
| `bot_response_rating` | yes | LLM pass/fail | Natural-language assertion |
| `response_match` | yes | LLM pass/fail | Natural-language assertion. Also supports PROMPT subjects |
| `coherence`, `conciseness`, `factuality`, `completeness` | no | LLM 0–100 | Quality scores |
| `task_resolution` | no | LLM 0–5 | **Requires conversation history** |
| `output_latency_milliseconds` | no | numeric | Latency |

One test case's `inputs` list can contain several inputs that share the same scorers, so paraphrase sets fan out
from one scorer definition.

## 7. Programmatic preview and traces

Interactive:

```bash
sf agent preview --api-name My_Published_Agent --target-org my-org --output-dir transcripts/run1
sf agent preview --authoring-bundle My_Agent_Bundle                     # Agent Script agent, simulated actions (default)
sf agent preview --authoring-bundle My_Agent_Bundle --use-live-actions --apex-debug
```

Scripted multi-turn (good for multi-turn and context-retention tests):

```bash
sf agent preview start --api-name My_Published_Agent --target-org my-org \
  --context-variables '$Context.VerifiedContactId=003XXXXXXXXXXXXXXX'
sf agent preview send --api-name My_Published_Agent --session-id <SESSION_ID> --utterance "Status of order 00012345?"
sf agent preview send --api-name My_Published_Agent --session-id <SESSION_ID> --utterance "When will it arrive?"
sf agent preview end  --api-name My_Published_Agent --session-id <SESSION_ID>      # prints the trace location
sf agent preview sessions                                                          # list cached sessions
```

- Published agents (`--api-name`) always use live actions. Authoring bundles need `--use-live-actions` or
  `--simulate-actions` with `preview start`.
- **Context variables**: `--context-variables 'Name=Value'`. A `$Context.` prefix means linked context variables,
  and bare names mean state variables. Values are always Text, so use `--context-variables-json` for typed values
  (`Text, Date, DateTime, Money, Ref, Boolean, Number, Object, List, Json`). Quote values in single quotes so the shell
  doesn't expand `$Context`.

Traces:

```bash
sf agent trace list --agent My_Agent --since 2026-11-01
sf agent trace read --session-id <SESSION_ID>                                     # summary: per-turn routing, actions, response
sf agent trace read --session-id <SESSION_ID> --format detail --dimension actions  # also: grounding | routing | errors
sf agent trace read --session-id <SESSION_ID> --format raw
sf agent trace delete --agent My_Agent --older-than 7d
```

Trace dimensions map neatly onto the defect taxonomy:
- `routing` → WT and LC
- `actions` → WA and WP (inputs, outputs, latency)
- `grounding` → UG
- `errors` → action failures

## 8. CI/CD and handling non-determinism

- Keep specs in source control, under `specs/`, one per agent or topic group. Pin `subjectVersion` for regression
  runs, and update it deliberately.
- In CI, run `sf agent test run --api-name … --wait <minutes> --result-format junit --output-dir test-results`, or
  `sf agent test run-eval … --result-format junit`. Publish the JUnit file.
- **Don't fail the build on a single LLM-judged flip.** Practical patterns:
  - Hard-gate on deterministic checks: topic, actions, custom evaluations on generated data.
  - Treat LLM-judged outcome/quality scores as thresholds over a suite ("≥ 90% of outcome checks pass"), or as warnings.
  - For critical cases, include paraphrase variants, or run the suite more than once and gate on pass rate.
- Track metrics over time (routing accuracy per topic, average latency), so you see drift after prompt, model, or release changes.

## 9. Gotchas

- `expectedTopic` and `expectedActions` take **API names**, not labels. `sf agent generate test-spec` offers
  valid names from your DX project.
- Legacy specs test single turns with optional `conversationHistory`. The history is supplied, not generated by the
  agent, so it tests "given this history, does the next turn work?" For true end-to-end multi-turn behaviour, also run
  scripted previews.
- A test that relied on a record open in the builder needs explicit `contextVariables` in the spec.
- Simulated-action previews (Agent Script) don't exercise real flows or Apex. Re-run live.
- Results can differ between agent versions, and between preview and channel deployments. Record the version and channel in every result.
- If a flag or field in this file is rejected by the user's CLI, trust their `--help` output, and tell them their
  version differs from v2.4.1.

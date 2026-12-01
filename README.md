# salesforce-qa-skills

A [Claude Code plugin marketplace](https://code.claude.com/docs/en/plugin-marketplaces) with three plugins for Salesforce quality engineering. Each plugin holds one skill.

| Plugin | Skill | Use it for |
| --- | --- | --- |
| `salesforce-qa` | `/salesforce-qa:salesforce-qa` | Functional and security test design across Salesforce clouds |
| `salesforce-agentforce-qa` | `/salesforce-agentforce-qa:salesforce-agentforce-qa` | Testing Agentforce agents |
| `salesforce-automation-qa` | `/salesforce-automation-qa:salesforce-automation-qa` | Playwright / Selenium UI automation for Lightning |

> **Status:** v1.0.0 scaffold. The `SKILL.md` and reference files are placeholders and will be filled in later.

## Install

You need Claude Code with plugin support.

### 1. Add the marketplace

From a GitHub repository (replace `<github-owner>` with the account or org that hosts this repo):

```
/plugin marketplace add <github-owner>/salesforce-qa-skills
```

Or from a local clone:

```
/plugin marketplace add ./path/to/salesforce-qa-skills
```

### 2. Install the plugins you want

```
/plugin install salesforce-qa@salesforce-qa-skills
/plugin install salesforce-agentforce-qa@salesforce-qa-skills
/plugin install salesforce-automation-qa@salesforce-qa-skills
```

The same steps work from your shell:

```bash
claude plugin marketplace add <github-owner>/salesforce-qa-skills
claude plugin install salesforce-qa@salesforce-qa-skills
claude plugin list
```

Run `/reload-plugins` or start a new session to pick up the skills. Claude loads a skill automatically when your request matches its description, or you can call it with its slash command.

### Update or remove

```bash
claude plugin marketplace update salesforce-qa-skills
claude plugin marketplace remove salesforce-qa-skills   # also uninstalls its plugins
```

## The skills

### salesforce-qa
Designs manual and regression test cases for Salesforce orgs.
- **Admin and security**: profiles, permission sets, field-level security, org-wide defaults, sharing
- **Sales Cloud**: leads, accounts, opportunities, forecasting
- **Service Cloud**: cases, entitlements, omni-channel, knowledge
- **Revenue Cloud**: CPQ and Revenue Lifecycle Management
- **Test case templates**: standard formats for writing up cases

### salesforce-agentforce-qa
Tests Agentforce agents end to end.
- **Agent anatomy**: topics, instructions, actions, guardrails
- **Utterance design**: happy path, paraphrase, ambiguous, out-of-scope, adversarial prompts
- **Testing Center and CLI**: running agent tests in Agentforce Testing Center and with the Salesforce CLI
- **Test spec examples**: sample specs with expected topics, actions, and outcomes

### salesforce-automation-qa
Builds and stabilizes UI automation against Lightning Experience.
- **Locator strategy**: role-based locators, shadow DOM, LWC vs Aura
- **Playwright patterns** and **Selenium patterns**
- **Auth and test data**: org login, session reuse, data setup and cleanup
- **Flakiness playbook**: common causes of flaky tests and how to fix them
- **assets/**: page-object and fixture templates

## Repository layout

```
salesforce-qa-skills/
├── .claude-plugin/marketplace.json     # marketplace catalog (lists the 3 plugins)
├── plugins/
│   └── <plugin-name>/
│       ├── .claude-plugin/plugin.json  # plugin manifest
│       └── skills/<plugin-name>/
│           ├── SKILL.md                # skill entry point (frontmatter: name, description)
│           ├── references/             # detail loaded on demand
│           └── assets/                 # templates (automation skill only)
├── scripts/validate.py                 # manifest + frontmatter checks
└── .github/workflows/validate.yml      # runs validate.py on PRs
```

## Validate locally

```bash
python scripts/validate.py
```

The script uses only the Python standard library. It checks that:
- `marketplace.json` is valid, and every listed plugin has a `./` source that exists
- every `plugin.json` is valid JSON with `name`, `description`, `version`, `author`, and `keywords`, and its name matches the marketplace entry
- every `SKILL.md` has YAML frontmatter with `name` (kebab-case, matching its folder) and `description`

It exits non-zero on errors. GitHub Actions runs it on every pull request.

If you have the Claude Code CLI installed, you can also run the official validator:

```bash
claude plugin validate .
```

## Adding a skill or plugin

1. Create `plugins/<name>/.claude-plugin/plugin.json`, with the same `name` as the folder.
2. Add `plugins/<name>/skills/<name>/SKILL.md` with `name` and `description` frontmatter.
3. Add an entry to `.claude-plugin/marketplace.json` with `"source": "./plugins/<name>"`.
4. Bump `version` in the plugin's `plugin.json` when you release changes, so installed users get the update.
5. Run `python scripts/validate.py`.

## Maintainer

Rakesh Sharma

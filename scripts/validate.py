#!/usr/bin/env python3
"""Validate the salesforce-qa-skills plugin marketplace.

Checks:
  * .claude-plugin/marketplace.json is valid JSON with name, owner.name and plugins,
    and every listed plugin has a "./"-relative source that exists on disk.
  * Every plugins/*/.claude-plugin/plugin.json is valid JSON with name, description,
    version, author.name and keywords, and its name matches the marketplace entry.
  * Every SKILL.md has YAML frontmatter with a non-empty name and description.

Standard library only. Exits 1 if any error is found; warnings do not fail the run.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

NAME_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
MAX_SKILL_NAME = 64
MAX_DESCRIPTION = 1024


class Report:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def _rel(self, path: Path) -> str:
        try:
            return path.relative_to(self.root).as_posix()
        except ValueError:
            return str(path)

    def error(self, path: Path, msg: str) -> None:
        self.errors.append(f"ERROR   {self._rel(path)}: {msg}")

    def warn(self, path: Path, msg: str) -> None:
        self.warnings.append(f"WARNING {self._rel(path)}: {msg}")


def load_json(path: Path, report: Report) -> dict | None:
    if not path.is_file():
        report.error(path, "file not found")
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        report.error(path, f"invalid JSON: {exc}")
        return None
    if not isinstance(data, dict):
        report.error(path, "top-level JSON value must be an object")
        return None
    return data


def non_empty_str(value: object) -> bool:
    return isinstance(value, str) and value.strip() != ""


# --------------------------------------------------------------------------- marketplace


def check_marketplace(root: Path, report: Report) -> dict[str, Path]:
    """Return {plugin name: plugin dir} for every valid marketplace entry."""
    path = root / ".claude-plugin" / "marketplace.json"
    data = load_json(path, report)
    if data is None:
        return {}

    if not non_empty_str(data.get("name")):
        report.error(path, '"name" is required and must be a non-empty string')
    owner = data.get("owner")
    if not isinstance(owner, dict) or not non_empty_str(owner.get("name")):
        report.error(path, '"owner.name" is required')
    if not non_empty_str(data.get("description")) and not non_empty_str(
        (data.get("metadata") or {}).get("description")
    ):
        report.warn(path, 'no "description" provided')

    plugins = data.get("plugins")
    if not isinstance(plugins, list) or not plugins:
        report.error(path, '"plugins" must be a non-empty array')
        return {}

    listed: dict[str, Path] = {}
    for i, entry in enumerate(plugins):
        where = f"plugins[{i}]"
        if not isinstance(entry, dict):
            report.error(path, f"{where} must be an object")
            continue
        name = entry.get("name")
        if not non_empty_str(name):
            report.error(path, f'{where}.name is required')
            continue
        where = f'plugins[{i}] "{name}"'
        if not NAME_RE.match(name):
            report.error(path, f"{where}: name must be kebab-case")
        if name in listed:
            report.error(path, f"{where}: duplicate plugin name")
            continue

        source = entry.get("source")
        if not isinstance(source, str):
            # Remote (object) sources can't be checked on disk.
            report.warn(path, f"{where}: non-relative source not checked on disk")
            continue
        if not source.startswith("./"):
            report.error(path, f'{where}: relative source must start with "./" (got "{source}")')
            continue
        if ".." in Path(source).parts or "\\" in source:
            report.error(path, f'{where}: source must not contain ".." or backslashes')
            continue
        plugin_dir = (root / source).resolve()
        if not plugin_dir.is_dir():
            report.error(path, f"{where}: source directory does not exist: {source}")
            continue
        if "version" in entry:
            report.warn(path, f'{where}: "version" is set here; plugin.json version takes precedence')
        listed[name] = plugin_dir
    return listed


# --------------------------------------------------------------------------- plugin.json


def check_plugin_manifest(plugin_dir: Path, expected_name: str | None, report: Report) -> None:
    path = plugin_dir / ".claude-plugin" / "plugin.json"
    data = load_json(path, report)
    if data is None:
        return

    name = data.get("name")
    if not non_empty_str(name):
        report.error(path, '"name" is required')
    else:
        if not NAME_RE.match(name):
            report.error(path, f'"name" must be kebab-case (got "{name}")')
        if expected_name and name != expected_name:
            report.error(path, f'"name" is "{name}" but marketplace entry is "{expected_name}"')
        if name != plugin_dir.name:
            report.warn(path, f'"name" "{name}" differs from folder name "{plugin_dir.name}"')

    for field in ("description", "version"):
        if not non_empty_str(data.get(field)):
            report.error(path, f'"{field}" is required and must be a non-empty string')

    author = data.get("author")
    if not isinstance(author, dict) or not non_empty_str(author.get("name")):
        report.error(path, '"author" must be an object with a non-empty "name"')

    keywords = data.get("keywords")
    if (
        not isinstance(keywords, list)
        or not keywords
        or not all(non_empty_str(k) for k in keywords)
    ):
        report.error(path, '"keywords" must be a non-empty array of strings')


# --------------------------------------------------------------------------- SKILL.md


def parse_frontmatter(text: str) -> dict[str, str] | None:
    """Minimal YAML frontmatter reader for top-level `key: value` pairs.

    Supports plain, quoted, and folded/literal (`>` / `|`) block scalars.
    Returns None if the file has no frontmatter block.
    """
    lines = text.lstrip("\ufeff").splitlines()
    if not lines or lines[0].strip() != "---":
        return None
    try:
        end = next(i for i in range(1, len(lines)) if lines[i].strip() == "---")
    except StopIteration:
        return None

    fields: dict[str, str] = {}
    key: str | None = None
    block: list[str] = []

    def flush() -> None:
        if key is not None and block:
            fields[key] = " ".join(s.strip() for s in block if s.strip())

    for line in lines[1:end]:
        m = re.match(r"^([A-Za-z0-9_-]+):\s*(.*)$", line)
        if m and not line.startswith((" ", "\t")):
            flush()
            key, value = m.group(1), m.group(2).strip()
            block = []
            if value in (">", "|", ">-", "|-", ">+", "|+", ""):
                fields[key] = ""
            else:
                if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                    value = value[1:-1]
                fields[key] = value
        elif key is not None and line.startswith((" ", "\t")):
            block.append(line)
    flush()
    return fields


def check_skill(skill_md: Path, report: Report) -> None:
    fm = parse_frontmatter(skill_md.read_text(encoding="utf-8"))
    if fm is None:
        report.error(skill_md, "missing YAML frontmatter (file must start with a '---' block)")
        return

    name = fm.get("name", "")
    if not name:
        report.error(skill_md, 'frontmatter "name" is required')
    else:
        if not NAME_RE.match(name):
            report.error(skill_md, f'"name" must be lowercase kebab-case (got "{name}")')
        if len(name) > MAX_SKILL_NAME:
            report.error(skill_md, f'"name" exceeds {MAX_SKILL_NAME} characters')
        if name != skill_md.parent.name:
            report.error(skill_md, f'"name" "{name}" must match folder "{skill_md.parent.name}"')

    description = fm.get("description", "")
    if not description:
        report.error(skill_md, 'frontmatter "description" is required')
    elif len(description) > MAX_DESCRIPTION:
        report.error(skill_md, f'"description" exceeds {MAX_DESCRIPTION} characters')


# --------------------------------------------------------------------------- main


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--root",
        type=Path,
        default=Path(__file__).resolve().parent.parent,
        help="marketplace repository root (default: parent of scripts/)",
    )
    args = parser.parse_args()
    root: Path = args.root.resolve()
    report = Report(root)

    listed = check_marketplace(root, report)

    plugins_root = root / "plugins"
    on_disk = sorted(p for p in plugins_root.iterdir() if p.is_dir()) if plugins_root.is_dir() else []
    listed_dirs = {d: n for n, d in listed.items()}
    for plugin_dir in on_disk:
        if plugin_dir.resolve() not in listed_dirs:
            report.warn(plugin_dir, "plugin folder is not listed in marketplace.json")
    for name, plugin_dir in listed.items():
        check_plugin_manifest(plugin_dir, name, report)
    for plugin_dir in on_disk:
        if plugin_dir.resolve() not in listed_dirs:
            check_plugin_manifest(plugin_dir, None, report)

    skills = sorted(root.glob("plugins/*/skills/*/SKILL.md"))
    for plugin_dir in on_disk:
        if not any(s.is_relative_to(plugin_dir) for s in skills):
            report.warn(plugin_dir, "plugin contains no skills/<name>/SKILL.md")
    for skill_md in skills:
        check_skill(skill_md, report)

    for line in report.warnings + report.errors:
        print(line)
    print(
        f"\nChecked {len(listed)} marketplace entries, {len(on_disk)} plugin folders, "
        f"{len(skills)} skills: {len(report.errors)} error(s), {len(report.warnings)} warning(s)."
    )
    return 1 if report.errors else 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Checks that the Apple TV and the Samsung app are the same where they should be. See Spec/README.md.

--write updates the files of the Apple TV app that come from Spec/ (App/Design.swift, App/Localizable.xcstrings). The
Samsung app reads Spec/ when it's built.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
errors: list[str] = []


def check_cases() -> int:
    tests = {
        "Swift": "\n".join(p.read_text() for p in (ROOT / "ColdTVCore/Tests").rglob("*.swift")),
        "TypeScript": "\n".join(p.read_text() for p in (ROOT / "tizen/test").rglob("*.ts")),
    }
    files = sorted((ROOT / "Spec").glob("*/fixtures/*.json"))
    for path in files:
        key = f"{path.parent.parent.name}/{path.stem}"
        try:
            cases = json.loads(path.read_text())["cases"]
            names = [case["name"] for case in cases]
            if not cases or any({"input", "expect"} - set(case) for case in cases):
                errors.append(f"{key}: every case needs a name, an input and what to expect")
        except (json.JSONDecodeError, KeyError, TypeError) as error:
            errors.append(f"{key}: {error!r}")
            continue
        errors.extend(f"{key}: more than one case is called '{n}'" for n in sorted({n for n in names if names.count(n) > 1}))
        errors.extend(f"{key}: no {language} test uses it" for language, text in tests.items() if f'"{key}"' not in text)
    # What doesn't fit into a file of cases is a test of the same name on both sides. relay.test.ts is Samsung's alone.
    swift = set(re.findall(r"@Test func (\w+)\(", tests["Swift"]))
    typescript = set(re.findall(r'^test\("(\w+)"', tests["TypeScript"], re.M))
    errors.extend(f"test {name} exists in Swift only" for name in sorted(swift - typescript))
    errors.extend(f"test {name} exists in TypeScript only" for name in sorted(typescript - swift))
    return len(files)


def design_swift() -> str:
    design = json.loads((ROOT / "Spec/design.json").read_text())
    lines = ["// From Spec/design.json, by scripts/check-contract.py --write.", "", "import CoreGraphics", "", "enum Design {"]
    lines += [f"    static let {name}: UInt32 = 0x{value[1:]}" for name, value in design["colors"].items()]
    lines += [
        f"    static let {name}{'' if name.endswith('Columns') else ': CGFloat'} = {value}"
        for name, value in design["sizes"].items()
    ]
    return "\n".join(lines + ["}", ""])


def texts() -> dict[str, str]:
    """The German text for each English one. `{s}` stands for a text, `{n}` for a whole number."""
    return json.loads((ROOT / "Spec/strings/de.json").read_text())


def catalog() -> str:
    def swift(text: str, has_values: bool) -> str:
        text = text.replace("%", "%%") if has_values else text
        return text.replace("{s}", "%@").replace("{n}", "%lld")

    path = ROOT / "App/Localizable.xcstrings"
    old = json.loads(path.read_text())
    # Xcode adds texts without anything to translate by itself.
    strings = {key: value for key, value in old["strings"].items() if not value.get("localizations")}
    for english, german in texts().items():
        has_values = bool(re.search(r"\{[sn]\}", english))
        unit = {"state": "translated", "value": swift(german, has_values)}
        strings[swift(english, has_values)] = {"localizations": {"de": {"stringUnit": unit}}}
    return json.dumps({**old, "strings": dict(sorted(strings.items()))}, ensure_ascii=False, indent=2) + "\n"


def check_generated(write: bool) -> None:
    for name, new in {"App/Design.swift": design_swift(), "App/Localizable.xcstrings": catalog()}.items():
        path = ROOT / name
        old = path.read_text() if path.exists() else ""
        is_same = json.loads(old or "0") == json.loads(new) if name.endswith("xcstrings") else old == new
        if is_same:
            continue
        if write:
            path.write_text(new)
            print(f"Updated {name}")
        else:
            errors.append(f"{name} doesn't match Spec/: run scripts/check-contract.py --write")


def check_texts() -> int:
    source = "\n".join(p.read_text() for p in (ROOT / "tizen/src").rglob("*.ts"))
    own = json.loads((ROOT / "tizen/src/app/de.json").read_text())
    both = texts()
    errors.extend(f"tizen/src/app/de.json: {text!r} is in Spec/strings already" for text in own if text in both)
    for english, german in {**both, **own}.items():
        if json.dumps(english, ensure_ascii=False) not in source and english not in UNUSED_ON_SAMSUNG:
            errors.append(f"the Samsung app never shows {english!r}")
        if sorted(re.findall(r"\{\w\}", english)) != sorted(re.findall(r"\{\w\}", german)):
            errors.append(f"the values in {english!r} and its translation differ")
    return len(both)


# Only for VoiceOver, and the menu of the system's player.
UNUSED_ON_SAMSUNG = {"Show controls", "Play or pause", "Chat layout", "Quality", "Jump to"}

check_generated("--write" in sys.argv[1:])
cases, strings = check_cases(), check_texts()
print("\n".join(errors) or f"The same on both: {cases} files of cases, {strings} texts, colors and sizes")
sys.exit(1 if errors else 0)

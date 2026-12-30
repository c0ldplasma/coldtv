# Spec

What both apps do: the Apple TV app (`App/`, `ColdTVCore/`, Swift) and the Samsung app (`tizen/`, TypeScript). They
share no code, so this folder is what keeps them the same.

- `<area>/SPEC.md` describes the behaviour. When the two apps disagree, it decides.
- `<area>/fixtures/<name>.json` are test cases that both have to pass. `scripts/check-contract.py` fails when one side
  doesn't use a file.
- `strings/de.json` has the German text for every English one, and `design.json` the colors and sizes. After changing
  them, run `python3 scripts/check-contract.py --write`, which updates the files of the Apple TV app.

To change behaviour: change the spec and the cases first, see both test suites fail, then change Swift and TypeScript.

```sh
swift test --package-path ColdTVCore
npm --prefix tizen test
python3 scripts/check-contract.py
```

A file has a `description` and `cases`, each with a unique `name`, an `input` and what to `expect`.

"""Copy the regex rules and skill aliases from the TypeScript app into rules.json."""
import json, re, pathlib
src = pathlib.Path(__file__).parent.parent / "src/shared"
scam, match = (src / "scamRules.ts").read_text(), (src / "matching.ts").read_text()
out = {}
for name, body in re.findall(r"const (\w+)_PATTERNS: RegExp\[\] = \[(.*?)\n\];", scam, re.S):
    out[name] = [l.strip().rstrip(",")[1:-2] for l in body.splitlines() if l.strip().startswith("/")]
body = re.search(r"SKILL_ALIAS_MAP[^{]*\{(.*?)\n\};", match, re.S).group(1)
out["aliases"] = {a or b: c for a, b, c in re.findall(r"^\s*(?:'([^']+)'|(\w+)): '([^']+)'", body, re.M)}
(pathlib.Path(__file__).parent / "rules.json").write_text(json.dumps(out, indent=1))

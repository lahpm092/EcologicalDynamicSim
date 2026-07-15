"""Regenerate the v1.1.0 golden fixtures (player_plan.json, team_report.json).

The v1.1.0 fixtures must be mutually consistent with the FROZEN v1.0.0 fixture
set, so they are built from ``contract/fixtures/roster.json`` +
``contract/fixtures/scenario.json`` (not from a regenerated roster) at the
default seed, validated against the new schemas, then written into
``contract/fixtures/`` and mirrored to ``codex/webapp/public/fixtures/``.

Run: ``python3 engine/tests/gen_team_fixtures.py``
"""
import json
import sys
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from hpx_sim import DEFAULT_SEED                      # noqa: E402
from hpx_sim.cla.team import build_team_report       # noqa: E402
from hpx_sim.io.contract import validate              # noqa: E402
from hpx_sim.paths import FIXTURES_DIR, REPO_ROOT     # noqa: E402

WEBAPP_FIXTURES = REPO_ROOT / "codex" / "webapp" / "public" / "fixtures"


def main() -> int:
    roster = json.load(open(FIXTURES_DIR / "roster.json"))
    scenario = json.load(open(FIXTURES_DIR / "scenario.json"))

    report = build_team_report(roster, scenario, DEFAULT_SEED)
    plans = report["players"]

    for obj, name in ((plans, "player_plan"), (report, "team_report")):
        errs = validate(obj, name)
        if errs:
            print(f"❌ {name} failed schema validation:")
            for e in errs[:20]:
                print("  -", e)
            return 1
        for out_dir in (FIXTURES_DIR, WEBAPP_FIXTURES):
            path = out_dir / f"{name}.json"
            with open(path, "w") as f:
                json.dump(obj, f, indent=2)
            print(f"wrote {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""hpx_sim command-line interface.

    python -m hpx_sim.cli <cmd> --seed SEED --out DIR

Commands: gen-data, scenario, mc, bottleneck, prescribe, loop, team-report, all.
Each emits schema-valid JSON via ``io/contract`` (validated on write).
``loop`` prints ``R0 -> R1  ΔR=...``; ``all`` runs the whole pipeline;
``team-report`` writes player_plan.json + team_report.json (contract v1.1.0).
"""
import argparse
import sys

from . import DEFAULT_SEED
from .io.contract import emit
from .paths import DEFAULT_ARTIFACTS_DIR
from . import pipeline


def _emit_all(objs: dict, out_dir) -> list:
    written = []
    for name, obj in objs.items():
        written.append(emit(obj, name, out_dir))
    return written


def cmd_gen_data(seed, out):
    world = pipeline.build_world(seed)
    return {"device_catalog": pipeline.gen_device_catalog(), "roster": world.roster}


def cmd_scenario(seed, out):
    world = pipeline.build_world(seed)
    from .scenario.geometry import build_scenario
    return {"scenario": build_scenario(), "affordance_eval": pipeline.gen_affordance_eval(world)}


def cmd_mc(seed, out):
    world = pipeline.build_world(seed)
    cfg, result = pipeline.gen_montecarlo(world, seed)
    return {"montecarlo_config": cfg, "montecarlo_result": result}


def cmd_bottleneck(seed, out):
    world = pipeline.build_world(seed)
    _, result = pipeline.gen_montecarlo(world, seed)
    return {"bottleneck": pipeline.gen_bottleneck(world, result)}


def cmd_prescribe(seed, out):
    world = pipeline.build_world(seed)
    _, result = pipeline.gen_montecarlo(world, seed)
    bottleneck = pipeline.gen_bottleneck(world, result)
    return {"bottleneck": bottleneck, "prescription": pipeline.gen_prescription(bottleneck)}


def cmd_loop(seed, out):
    world = pipeline.build_world(seed)
    _, result = pipeline.gen_montecarlo(world, seed)
    bottleneck = pipeline.gen_bottleneck(world, result)
    prescription = pipeline.gen_prescription(bottleneck)
    closed = pipeline.gen_closed_loop(world, bottleneck, prescription, seed)
    r0 = closed["baseline"]["realized_rate"]
    r1 = closed["post"]["realized_rate"]
    print(f"R0 -> R1  ΔR={closed['delta_realized']:+.3f}  ({r0:.3f} -> {r1:.3f})  "
          f"target={bottleneck['primary_capacity']} resolved={closed['resolved']}")
    return {"closed_loop_result": closed}


def cmd_team_report(seed, out):
    from .cla.team import build_team_report
    from .scenario.geometry import build_scenario

    world = pipeline.build_world(seed)
    report = build_team_report(world.roster, build_scenario(), seed)
    for p in report["players"]:
        print(f"  {p['player_id']} {p['name']:<16} R0={p['baseline_realized_rate']:.3f} "
              f"ΔR={p['projected_delta_realized']:+.3f} target={p['ranked_bottlenecks'][0]['capacity']}")
    return {"player_plan": report["players"], "team_report": report}


def cmd_all(seed, out):
    objs = pipeline.run_all(seed)
    closed, bn = objs["closed_loop_result"], objs["bottleneck"]
    r0, r1 = closed["baseline"]["realized_rate"], closed["post"]["realized_rate"]
    print(f"R0 -> R1  ΔR={closed['delta_realized']:+.3f}  ({r0:.3f} -> {r1:.3f})  "
          f"target={bn['primary_capacity']} resolved={closed['resolved']}")
    print("(run `team-report` for per-player development plans + squad analytics)")
    return objs


COMMANDS = {
    "gen-data": cmd_gen_data,
    "scenario": cmd_scenario,
    "mc": cmd_mc,
    "bottleneck": cmd_bottleneck,
    "prescribe": cmd_prescribe,
    "loop": cmd_loop,
    "team-report": cmd_team_report,
    "all": cmd_all,
}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="hpx_sim.cli", description="HPX simulation engine CLI")
    parser.add_argument("command", choices=sorted(COMMANDS.keys()))
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED, help=f"RNG seed (default {DEFAULT_SEED})")
    parser.add_argument("--out", default=str(DEFAULT_ARTIFACTS_DIR),
                        help=f"output directory (default {DEFAULT_ARTIFACTS_DIR})")
    args = parser.parse_args(argv)

    objs = COMMANDS[args.command](args.seed, args.out)
    written = _emit_all(objs, args.out)
    for w in written:
        print(f"wrote {w}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

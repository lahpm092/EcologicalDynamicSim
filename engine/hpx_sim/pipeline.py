"""End-to-end pipeline: build each contract artifact deterministically from a seed.

Every stage recomputes its deterministic upstream inputs so a single subcommand
produces the same artifact as the same stage inside ``all``.
"""
from dataclasses import dataclass
from typing import Callable

from .affordance.funnel import eval_frame, frame_kpis
from .catalog.devices import load_catalog
from .cla.prescribe import build_prescription
from .data.synth import build_roster
from .loop.closed_loop import build_closed_loop
from .model.player import PlayerVector
from .model.synergy import SynergyGraph
from .scenario.geometry import build_scenario, build_scene, Scene
from .sim.bottleneck import build_bottleneck
from .sim.montecarlo import build_mc_config, build_mc_result

SCENARIO_ID = "scn_4v3_baseline"

# lane keys allowed by affordance_eval.schema.json (strip value/turnover)
_LANE_KEYS = ("id", "type", "from", "to", "cooperative", "exists", "difficulty",
              "p_perc", "p_sel", "p_real", "S", "color", "geometry")


@dataclass
class World:
    roster: dict
    carrier: PlayerVector
    scene: Scene
    edge_weight: Callable[[str, str], float]


def build_world(seed: int) -> World:
    roster = build_roster(seed)
    scene = build_scene()
    carrier = next(PlayerVector.from_dict(p) for p in roster["players"] if p["id"] == scene.carrier)
    graph = SynergyGraph(roster["synergy_graph"]["edges"])
    return World(roster=roster, carrier=carrier, scene=scene, edge_weight=graph.edge_weight)


def gen_device_catalog() -> dict:
    return load_catalog().as_dict()


def gen_affordance_eval(world: World) -> dict:
    press = world.scene.constraints["press_intensity"]
    lanes = eval_frame(world.carrier.mu(), world.scene, world.edge_weight,
                       press=press, fatigue=1.0, space=1.0)
    kpis = frame_kpis(lanes)
    return {
        "scenario_id": SCENARIO_ID,
        "carrier_id": world.scene.carrier,
        "lanes": [{k: l[k] for k in _LANE_KEYS} for l in lanes],
        "kpis": kpis,
    }


def gen_montecarlo(world: World, seed: int) -> tuple:
    cfg = build_mc_config(SCENARIO_ID, seed)
    result = build_mc_result(world.carrier, world.scene, world.edge_weight, SCENARIO_ID, seed)
    return cfg, result


def gen_bottleneck(world: World, mc_result: dict) -> dict:
    return build_bottleneck(world.carrier, world.scene, world.edge_weight, mc_result, SCENARIO_ID)


def gen_prescription(bottleneck: dict) -> dict:
    return build_prescription(bottleneck)


def gen_closed_loop(world: World, bottleneck: dict, prescription: dict, seed: int) -> dict:
    return build_closed_loop(world.carrier, world.scene, world.edge_weight,
                             bottleneck, prescription, SCENARIO_ID, seed)


def run_all(seed: int) -> dict:
    """Build every artifact and return {name: obj}."""
    world = build_world(seed)
    cfg, mc_result = gen_montecarlo(world, seed)
    bottleneck = gen_bottleneck(world, mc_result)
    prescription = gen_prescription(bottleneck)
    closed = gen_closed_loop(world, bottleneck, prescription, seed)
    return {
        "device_catalog": gen_device_catalog(),
        "roster": world.roster,
        "scenario": build_scenario(),
        "affordance_eval": gen_affordance_eval(world),
        "montecarlo_config": cfg,
        "montecarlo_result": mc_result,
        "bottleneck": bottleneck,
        "prescription": prescription,
        "closed_loop_result": closed,
    }

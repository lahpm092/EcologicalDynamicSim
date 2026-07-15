"""CLA rule templates keyed by capacity.

Extends the reference model's 6 rules to cover **all 27** primary capacities
across the perceive / select / realize stages. Every ``device`` id references a
real entry in ``device_catalog.json`` (validated in tests). Each rule carries
Constraint-Led task / environment / individual constraints, the tests to track,
and the funnel stage it moves.
"""
from typing import Dict, List, Tuple

from ..model.capacities import STAGE_OF_CAPACITY

DeviceUse = Tuple[str, str]  # (device_id, use in {measure, train, measure_train})


def _rule(devices: List[DeviceUse], tests: List[str], task: List[str],
          env: List[str], individual: List[str]) -> dict:
    # always track the in-sim realized rate as the transfer KPI
    if "sim_realized_rate" not in tests:
        tests = tests + ["sim_realized_rate"]
    return {"devices": devices, "tests": tests, "task": task, "env": env, "individual": individual}


RULES: Dict[str, dict] = {
    # ---- perception (perceive stage) ----------------------------------------
    "visual_reaction": _rule(
        [("blazepod", "measure_train"), ("dynavision_d2", "measure_train"), ("senaptec_station", "measure")],
        ["senaptec_visuomotor_rt_ms", "dynavision_hits_min", "blazepod_avg_rt_ms"],
        ["2-touch limit to compress decision time", "reactive pass cue on light trigger"],
        ["reduce feed window (faster service)", "add 1 peripheral distractor light"],
        ["scan-before-receive cue", "strobe overload blocks (senaptec_strobe)"]),
    "mot_tracking": _rule(
        [("neurotracker", "measure_train"), ("senaptec_station", "measure")],
        ["neurotracker_3dmot_threshold"],
        ["track 2 runners while receiving"], ["increase moving distractors"], ["progressive 3D-MOT load"]),
    "anticipation": _rule(
        [("vr_rezzil", "measure_train"), ("eye_tracking", "measure")],
        ["vr_decision_quality", "quiet_eye_ms"],
        ["occluded-cue recognition drills"], ["earlier ball-flight occlusion"], ["pattern-recognition VR blocks"]),
    "quiet_eye": _rule(
        [("eye_tracking", "measure_train"), ("senaptec_station", "measure")],
        ["quiet_eye_ms", "fixation_count"],
        ["fixate final target before releasing"], ["shrink target window under pressure"], ["quiet-eye gaze training blocks"]),
    "scan_frequency": _rule(
        [("eye_tracking", "measure_train"), ("senaptec_strobe", "train"), ("vr_rezzil", "measure")],
        ["scan_rate_hz", "fixation_count"],
        ["mandatory shoulder-check before receiving"], ["add blindside runners"], ["scanning cue + strobe overload"]),

    # ---- decision (select stage) --------------------------------------------
    "decision_speed": _rule(
        [("vr_rezzil", "measure_train"), ("blazepod", "train")],
        ["vr_decision_latency_ms"],
        ["shot-clock on possession"], ["numerical underload 3v3"], ["decision-under-time drills"]),
    "decision_quality": _rule(
        [("vr_rezzil", "measure_train"), ("neurotracker", "measure")],
        ["vr_decision_quality"],
        ["reward highest-EV option choice"], ["variable defender screens"], ["video-cued option-ranking review"]),
    "option_generation": _rule(
        [("vr_rezzil", "measure_train"), ("skillcorner", "measure")],
        ["options_generated_count", "spatiotemporal_pos"],
        ["reward finding a 3rd option"], ["free-play small-sided with floaters"], ["scan-and-name-options constraint"]),

    # ---- locomotor (realize stage) ------------------------------------------
    "acceleration": _rule(
        [("sprint_1080", "measure_train"), ("freelap_gates", "measure"), ("optojump", "measure")],
        ["0-10m_time_s", "fv_profile"],
        ["timed third-man run windows"], ["larger space to attack"], ["resisted-sprint F-V blocks"]),
    "max_speed": _rule(
        [("stalker_radar", "measure_train"), ("freelap_gates", "measure")],
        ["max_velocity_ms", "accel_curve"],
        ["long driving-run finishes"], ["extend pitch length to top out speed"], ["max-velocity sprint technique blocks"]),
    "cod_agility": _rule(
        [("optojump", "measure_train"), ("freelap_gates", "measure"), ("kinexon", "measure")],
        ["505_cod_time_s", "contact_time_ms"],
        ["1v1 cut-and-go under a defender"], ["tighten pitch to force cuts"], ["reactive change-of-direction drills"]),
    "repeated_sprint": _rule(
        [("catapult_gps", "measure_train"), ("freelap_gates", "measure")],
        ["rsa_decrement_pct", "hsr_distance_m"],
        ["repeat-sprint transition game"], ["short recovery between reps"], ["repeated-sprint conditioning blocks"]),

    # ---- neuromuscular (realize stage) --------------------------------------
    "power_rsi": _rule(
        [("optojump", "measure_train"), ("vald_ecosystem", "measure")],
        ["rsi", "rsi_mod"],
        ["explosive first step from receive"], ["reactive jump-to-sprint cue"], ["plyometric / RSI blocks"]),
    "max_force": _rule(
        [("vald_ecosystem", "measure_train"), ("gymaware_vbt", "measure")],
        ["iso_force_n", "bar_velocity_ms"],
        ["hold off contact to release pass"], ["allow legal shoulder contact"], ["max-strength VBT blocks"]),
    "eccentric_strength": _rule(
        [("kbox_flywheel", "measure_train"), ("vald_ecosystem", "measure"), ("biodex_iso", "measure")],
        ["ecc_power_w", "ecc_hamstring_n"],
        ["decelerate-and-plant finishes"], ["high-decel transition constraint"], ["flywheel eccentric blocks"]),
    "fv_balance": _rule(
        [("sprint_1080", "measure_train"), ("gymaware_vbt", "measure")],
        ["fv_profile", "velocity_loss_pct"],
        ["mixed load-velocity finishing"], ["vary resistance across reps"], ["F-V profile-guided load blocks"]),

    # ---- technical (realize stage) ------------------------------------------
    "execution_fidelity": _rule(
        [("xsens_mvn", "measure_train"), ("highspeed_cam", "measure")],
        ["coordination_variability", "gesture_timing_ms"],
        ["constraint on receiving surface"], ["variable service angles"], ["representative technical reps"]),
    "coordination_var": _rule(
        [("xsens_mvn", "measure_train"), ("theia3d", "measure"), ("delsys_emg", "measure")],
        ["coordination_var", "emg_timing_ms"],
        ["repeat gesture under varied constraint"], ["differential-learning variations"], ["coordination-variability retraining"]),
    "bilateral_symmetry": _rule(
        [("vald_ecosystem", "measure_train"), ("optojump", "measure")],
        ["lr_asymmetry_pct"],
        ["weak-foot receiving + release constraint"], ["force actions to weak side"], ["bilateral technical balance blocks"]),
    "first_touch": _rule(
        [("highspeed_cam", "measure_train"), ("xsens_mvn", "measure"), ("dartfish_hudl", "measure")],
        ["first_touch_error_cm", "gesture_timing_ms"],
        ["directional first-touch out of pressure (2-touch)", "receive-on-the-half-turn constraint"],
        ["weighted/variable service under a closing defender", "reduced control zone"],
        ["representative first-touch reps with high-speed video feedback"]),

    # ---- physiology (realize stage) -----------------------------------------
    "vo2max": _rule(
        [("cosmed_k5", "measure_train"), ("moxy_nirs", "measure")],
        ["vo2max", "smo2"],
        ["extended high-tempo possession"], ["larger pitch, fewer rests"], ["HIIT aerobic-power blocks"]),
    "lactate_threshold": _rule(
        [("lactate_scout", "measure_train"), ("cosmed_k5", "measure")],
        ["lactate_threshold", "lactate_mmol"],
        ["sustained tempo transition game"], ["threshold-pace interval constraint"], ["lactate-threshold conditioning"]),
    "running_economy": _rule(
        [("cosmed_k5", "measure_train"), ("catapult_gps", "measure")],
        ["running_economy", "playerload"],
        ["efficient repeated support runs"], ["economy-paced volume blocks"], ["running-economy / gait blocks"]),
    "fatigue_resistance": _rule(
        [("catapult_gps", "measure_train"), ("polar_team_hr", "measure"), ("moxy_nirs", "measure")],
        ["acwr", "trimp"],
        ["late-game high-press scenario reps"], ["accumulate load before the rep"], ["progressive load-tolerance blocks"]),

    # ---- resilience (realize stage) -----------------------------------------
    "hrv_readiness": _rule(
        [("polar_h10", "measure_train"), ("kubios", "measure_train")],
        ["rmssd", "readiness"],
        ["auto-regulated session intensity"], ["match load to readiness score"], ["HRV-guided recovery protocol"]),
    "tissue_integrity": _rule(
        [("msk_ultrasound", "measure_train"), ("mri_latimed", "measure")],
        ["tissue_state", "injury_status"],
        ["graded return-to-load actions"], ["control high-strain exposures"], ["tissue-remodelling loading program"]),
    "load_tolerance": _rule(
        [("catapult_gps", "measure_train"), ("kubios", "measure"), ("msk_ultrasound", "measure")],
        ["acwr", "playerload"],
        ["progressive exposure to peak reps"], ["cap acute:chronic spikes"], ["load-tolerance ramp program"]),
}

# fallback rule for any capacity not explicitly covered
_FALLBACK = "execution_fidelity"


def get_rule(capacity: str) -> dict:
    """Return the rule for a capacity (falls back to execution_fidelity)."""
    return RULES.get(capacity) or RULES[_FALLBACK]


def stage_of(capacity: str) -> str:
    return STAGE_OF_CAPACITY.get(capacity, "realize")

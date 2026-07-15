"""Affordance funnel: perceive / select / realize probabilities + lane color + KPIs."""
from .funnel import (
    K_P,
    K_R,
    add_selection,
    color_for,
    det_realized,
    eval_frame,
    frame_kpis,
    lane_probs,
    p_perceive,
    p_realize,
    selection_tau,
)

__all__ = [
    "K_P", "K_R", "add_selection", "color_for", "det_realized", "eval_frame",
    "frame_kpis", "lane_probs", "p_perceive", "p_realize", "selection_tau",
]

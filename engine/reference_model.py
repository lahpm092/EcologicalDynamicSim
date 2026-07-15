"""Phase-0 fixture generator for the HPX Ecological Dynamics Simulator contract.

Produces mutually-consistent golden fixtures (shared ids across roster -> scenario ->
affordance_eval -> montecarlo -> bottleneck -> prescription -> closed_loop) using a compact
reference implementation of the affordance funnel. This same math is ported into engine/ later.
Deterministic: fixed seed, no wall-clock.
"""
import json, math, os
import numpy as np

# NOTE: this is the PINNED REFERENCE MODEL. Port its math into hpx_sim/ modules — do NOT rely on
# running it. Outputs are redirected to a throwaway dir so it can never clobber the FROZEN contract
# fixtures. (Originally wrote to contract/fixtures + codex public fixtures during Phase 0.)
OUT = "/Users/hive/Claude Code/EcologicalDynamicSim/engine/artifacts/_reference_check"
COPY = "/Users/hive/Claude Code/EcologicalDynamicSim/engine/artifacts/_reference_check"
os.makedirs(OUT, exist_ok=True); os.makedirs(COPY, exist_ok=True)
VERSION = "1.0.0"
SEED = 20260715
rng = np.random.default_rng(SEED)

# ---------------------------------------------------------------- capacities
GROUPS = {
    "perception": ["visual_reaction","mot_tracking","anticipation","quiet_eye","scan_frequency"],
    "decision": ["decision_speed","decision_quality","option_generation"],
    "locomotor": ["acceleration","max_speed","cod_agility","repeated_sprint"],
    "neuromuscular": ["power_rsi","max_force","eccentric_strength","fv_balance"],
    "technical": ["execution_fidelity","coordination_var","bilateral_symmetry","first_touch"],
    "physiology": ["vo2max","lactate_threshold","running_economy","fatigue_resistance"],
    "resilience": ["hrv_readiness","tissue_integrity","load_tolerance"],
}
ALL_CAPS = [c for cs in GROUPS.values() for c in cs]
def z(mu): return (mu - 50.0) / 15.0

# archetype -> per-group mean offset (points on 0-100), plus specific overrides
ARCH = {
    "perceptor":     {"perception":18,"decision":12,"technical":2,"locomotor":-4,"neuromuscular":-4,"physiology":-2,"resilience":2},
    "athlete":       {"locomotor":20,"neuromuscular":15,"physiology":8,"perception":-6,"technical":-4,"decision":-2,"resilience":4},
    "technician":    {"technical":18,"decision":8,"perception":4,"locomotor":-3,"neuromuscular":-2,"physiology":0,"resilience":2},
    "engine":        {"physiology":20,"locomotor":6,"neuromuscular":-4,"perception":-2,"technical":-2,"decision":2,"resilience":8},
    "fragile_elite": {"perception":14,"technical":14,"decision":10,"locomotor":8,"neuromuscular":6,"physiology":0,"resilience":-24},
    "balanced":      {"perception":4,"decision":4,"locomotor":4,"neuromuscular":4,"technical":4,"physiology":4,"resilience":4},
    "connector":     {"decision":14,"perception":10,"technical":6,"locomotor":-2,"neuromuscular":-2,"physiology":2,"resilience":4},
    "poacher":       {"perception":10,"locomotor":14,"technical":8,"neuromuscular":8,"decision":2,"physiology":-6,"resilience":2},
}
SPECIAL = {  # capacity-specific nudges layered on group offset
    "poacher": {"anticipation":8,"acceleration":8,"first_touch":6},
    "connector": {"scan_frequency":10,"option_generation":12},
    "engine": {"fatigue_resistance":12,"repeated_sprint":10},
    "fragile_elite": {"tissue_integrity":-8,"load_tolerance":-8},
    "perceptor": {"visual_reaction":8,"scan_frequency":6},
    "technician": {"first_touch":8,"execution_fidelity":6},
}

def make_caps(arch, jitter):
    off = ARCH[arch]; sp = SPECIAL.get(arch, {})
    caps = {}
    for g, keys in GROUPS.items():
        for k in keys:
            mu = 50 + off.get(g,0) + sp.get(k,0) + jitter*rng.normal(0,3)
            mu = float(np.clip(mu, 8, 96))
            # sigma: lower-confidence (resilience / vision-derived) get a touch more spread
            base_sd = 6.0 + (2.5 if g in ("resilience","perception") else 0.0)
            sigma = float(np.clip(base_sd + rng.normal(0,1.0), 3.5, 12))
            caps[k] = {"mu": round(mu,1), "sigma": round(sigma,1)}
    return caps

ROSTER_SPEC = [
    ("p01","Nadia Okafor","perceptor","AM"),
    ("p02","Théo Marchand","athlete","W"),
    ("p03","Ren Takahashi","technician","CM"),
    ("p04","Beatriz Alvarez","engine","CM"),
    ("p05","Kai Lindqvist","fragile_elite","ST"),
    ("p06","Marco Devlin","balanced","AM"),
    ("p07","Youssef Haddad","connector","DM"),
    ("p08","Dylan Pierce","poacher","ST"),
    ("p09","Ana Sokolova","athlete","FB"),
    ("p10","Ibrahim Ndiaye","technician","W"),
    ("p11","Lucas Moretti","perceptor","CM"),
    ("p12","Sofia Reyes","balanced","CB"),
]
players = []
for pid,name,arch,role in ROSTER_SPEC:
    players.append({"id":pid,"name":name,"archetype":arch,"role":role,"capacities":make_caps(arch,1.0)})

# synergy edges among a connected subset (attackers + connector)
def edge(a,b,tempo,spatial):
    w = round(0.35*tempo + 0.35*spatial + 0.30*min(tempo,spatial),3)
    return {"a":a,"b":b,"tempo_sync":round(tempo,3),"spatial":round(spatial,3),"weight":w}
edges = [
    edge("p01","p05",0.82,0.78), edge("p01","p08",0.74,0.71), edge("p01","p02",0.68,0.66),
    edge("p05","p08",0.63,0.70), edge("p02","p01",0.68,0.66), edge("p07","p01",0.80,0.75),
    edge("p07","p03",0.77,0.72), edge("p03","p04",0.71,0.69), edge("p11","p01",0.66,0.70),
    edge("p08","p02",0.60,0.64), edge("p10","p02",0.58,0.61), edge("p04","p05",0.55,0.60),
]
roster = {"version":VERSION,"seed":SEED,"players":players,"synergy_graph":{"edges":edges}}

# ---------------------------------------------------------------- scenario 4v3
CARRIER="p01"
attackers = {  # id -> pos
    "p01":(20.0,15.0), "p05":(28.5,20.0), "p08":(27.0,10.0), "p02":(24.0,26.0),
}
defenders = {"d1":(26.0,16.0),"d2":(29.0,12.0),"d3":(28.0,22.5)}
att_roles={"p01":"AM","p05":"ST","p08":"ST","p02":"W"}
PITCH=(40.0,30.0); PROG_LINE=32.0
scenario_players=[]
for pid,(x,y) in attackers.items():
    scenario_players.append({"id":pid,"team":"attack","role":att_roles[pid],"x":x,"y":y,
                             "vx":0.0,"vy":0.0,"has_ball":pid==CARRIER})
for did,(x,y) in defenders.items():
    scenario_players.append({"id":did,"team":"defense","role":"CB","x":x,"y":y,"vx":0.0,"vy":0.0})
CONSTRAINTS={"pitch_length":40.0,"pitch_width":30.0,"numeric_relation":"4v3",
             "press_intensity":0.5,"target_rule":"progress_line","fatigue_precondition":0.0,"ball_speed":18.0}
scenario={"id":"scn_4v3_baseline","name":"4v3 attacking third — central overload",
          "pitch":{"length":PITCH[0],"width":PITCH[1]},"progression_line":PROG_LINE,
          "players":scenario_players,"ball":{"x":20.0,"y":15.0,"carrier_id":CARRIER},"constraints":CONSTRAINTS}

# ---------------------------------------------------------------- funnel model
def dist(a,b): return math.hypot(a[0]-b[0],a[1]-b[1])
def seg_clearance(p,q):
    # min distance from any defender to segment p-q
    best=99.0
    for d in defenders.values():
        px,py=p; qx,qy=q; dx,dy=qx-px,qy-py
        L2=dx*dx+dy*dy
        t=0.0 if L2==0 else max(0,min(1,((d[0]-px)*dx+(d[1]-py)*dy)/L2))
        proj=(px+t*dx,py+t*dy)
        best=min(best,dist(d,proj))
    return best

CLR_REF, WIN_REF, DIST_REF = 4.0, 2.0, 22.0
def difficulty(p,q,press,space=1.0):
    clr=seg_clearance(p,q)*space; d=dist(p,q)
    closing=1.5+3.5*press
    window=clr/closing
    val=0.45*(1-min(clr,CLR_REF)/CLR_REF)+0.35*(1-min(window,WIN_REF)/WIN_REF)+0.20*min(d,DIST_REF)/DIST_REF
    return float(np.clip(val,0.02,0.98)), clr

# per-affordance perceive/motor weightings and value/turnover
PERC_W={"visual_reaction":0.40,"mot_tracking":0.25,"anticipation":0.20,"scan_frequency":0.15}
MOTOR_W={
 "line_splitting_pass":{"execution_fidelity":0.45,"first_touch":0.20,"power_rsi":0.10,"bilateral_symmetry":0.10,"max_force":0.15},
 "through_ball_timing_run":{"execution_fidelity":0.35,"anticipation":0.15,"acceleration":0.25,"first_touch":0.15,"max_force":0.10},
 "third_man_run":{"acceleration":0.35,"execution_fidelity":0.25,"cod_agility":0.20,"repeated_sprint":0.20},
 "switch_of_play":{"max_force":0.35,"execution_fidelity":0.30,"fv_balance":0.20,"bilateral_symmetry":0.15},
 "one_v_one_dribble":{"cod_agility":0.35,"acceleration":0.25,"first_touch":0.20,"execution_fidelity":0.20},
 "give_and_go":{"first_touch":0.30,"execution_fidelity":0.25,"acceleration":0.25,"cod_agility":0.20},
 "driving_run_into_space":{"acceleration":0.35,"max_speed":0.30,"repeated_sprint":0.20,"cod_agility":0.15},
 "hold_retain":{"first_touch":0.45,"execution_fidelity":0.35,"coordination_var":0.20},
}
VALUE={"line_splitting_pass":0.90,"through_ball_timing_run":1.0,"third_man_run":0.85,"switch_of_play":0.60,
       "one_v_one_dribble":0.70,"give_and_go":0.80,"driving_run_into_space":0.75,"hold_retain":0.15}
TURN={"line_splitting_pass":0.35,"through_ball_timing_run":0.40,"third_man_run":0.28,"switch_of_play":0.30,
      "one_v_one_dribble":0.45,"give_and_go":0.33,"driving_run_into_space":0.25,"hold_retain":0.05}
COOP={"through_ball_timing_run","third_man_run","give_and_go"}
# realize-margin bonus per affordance type (safe options like retaining are high-probability by nature)
REALIZE_BONUS={"hold_retain":0.60}
K_P,K_R=1.5,1.4

def caps_of(pid): return {k:v["mu"] for k,v in next(p for p in players if p["id"]==pid)["capacities"].items()}

def edge_weight(a,b):
    for e in edges:
        if {e["a"],e["b"]}=={a,b}: return e["weight"]
    return 0.0

def p_perceive(mu,d,press,ndist):
    perc=sum(w*z(mu[k]) for k,w in PERC_W.items())
    D=1.0*d+0.8*press+0.5*(ndist/3.0)-0.60
    return 1/(1+math.exp(-K_P*(perc-D)))

def p_realize(mu,typ,d,fatigue,syn):
    # fatigue in [0,1] (1=fresh) applies an ADDITIVE penalty to the realize margin,
    # so it bites even when exec_eff is near the population mean (z~0).
    exec_eff=sum(w*z(mu[k]) for k,w in MOTOR_W[typ].items())
    fat_pen=0.9*(1.0-fatigue)
    D=-0.40+1.2*d
    bonus=REALIZE_BONUS.get(typ,0.0)
    return 1/(1+math.exp(-K_R*(exec_eff*syn-D-fat_pen+bonus)))

def candidate_lanes():
    C=attackers[CARRIER]
    lanes=[
        ("l1","line_splitting_pass","p05",attackers["p05"]),
        ("l2","line_splitting_pass","p08",attackers["p08"]),
        ("l3","through_ball_timing_run","p05",(attackers["p05"][0]+3,attackers["p05"][1])),
        ("l4","switch_of_play","p02",attackers["p02"]),
        ("l5","one_v_one_dribble",None,(C[0]+6,C[1]+1)),
        ("l6","give_and_go","p08",attackers["p08"]),
        ("l7","driving_run_into_space",None,(C[0]+9,C[1]-2)),
        ("l8","hold_retain",None,(C[0]-2,C[1])),
    ]
    return C,lanes

def eval_frame(mu_override=None, press=None, fatigue=1.0, space=1.0):
    press = CONSTRAINTS["press_intensity"] if press is None else press
    mu=caps_of(CARRIER)
    if mu_override:
        for k,v in mu_override.items(): mu[k]=v
    C,lanes=candidate_lanes()
    out=[]
    for lid,typ,to,q in lanes:
        if typ=="hold_retain":
            exists,d,clr=True,0.10,9.0
        elif typ in ("driving_run_into_space","one_v_one_dribble"):
            d,clr=difficulty(C,q,press,space); exists=clr>0.4
        else:
            d,clr=difficulty(C,q,press,space); exists=clr>0.8 and q[0]>=C[0]-2
        ndist=sum(1 for dd in defenders.values() if dist(dd,q)<4.0)
        syn=1+0.25*edge_weight(CARRIER,to) if (typ in COOP and to) else 1.0
        pp=p_perceive(mu,d,press,ndist) if exists else 0.0
        pr=p_realize(mu,typ,d,fatigue,syn) if exists else 0.0
        out.append({"id":lid,"type":typ,"from":CARRIER,"to":to,"cooperative":typ in COOP,
                    "exists":exists,"difficulty":round(d,3),"p_perc":round(pp,3),"p_real":round(pr,3),
                    "value":VALUE[typ],"turnover":TURN[typ],
                    "geometry":{"x1":C[0],"y1":C[1],"x2":q[0],"y2":q[1]}})
    # selection: softmax EV over existing & perceived lanes (competitive)
    dq=z(mu["decision_quality"]); ds=z(mu["decision_speed"]); time_demand=0.6+0.8*press
    tau=0.5*math.exp(-0.5*dq)*(1+0.6*max(0,time_demand-ds))
    ev=np.array([(l["value"]*l["p_real"]-l["turnover"]*(1-l["p_real"])) if l["exists"] else -9 for l in out])
    ex=np.exp((ev-ev.max())/max(tau,1e-3)); ex=np.where(ev<=-8,0,ex); psel=ex/ex.sum()
    for l,ps in zip(out,psel):
        l["p_sel"]=round(float(ps),3)
        # S (lane color) = realizability of the option IF attempted = exists*p_perc*p_real.
        # Selection competition is reported separately as p_sel; it feeds the aggregate KPI, not the color.
        l["S"]=round(float(l["exists"]*l["p_perc"]*l["p_real"]),3)
        l["color"]="green" if l["S"]>=0.60 else ("yellow" if l["S"]>=0.30 else "red")
    return mu,out

mu0,lanes0=eval_frame()
best=max(lanes0,key=lambda l:l["S"])
# frame realized affordance rate = end-to-end (perceive AND select AND realize) summed over
# PROGRESSIVE lanes (value>=0.6). This is consistent with the Monte Carlo "progress" outcome.
realized=sum(l["exists"]*l["p_perc"]*l["p_sel"]*l["p_real"] for l in lanes0 if l["value"]>=0.6)
prog=sum(l["exists"]*l["p_perc"]*l["p_sel"]*l["p_real"]*l["value"] for l in lanes0)
turn=sum(l["p_sel"]*l["turnover"] for l in lanes0)
aff_eval={"scenario_id":scenario["id"],"carrier_id":CARRIER,
          "lanes":[{k:l[k] for k in ("id","type","from","to","cooperative","exists","difficulty","p_perc","p_sel","p_real","S","color","geometry")} for l in lanes0],
          "kpis":{"realized_affordance_rate":round(float(np.clip(realized,0,1)),3),
                  "progression_prob":round(float(np.clip(prog,0,1)),3),
                  "turnover_risk":round(float(np.clip(turn,0,1)),3),"best_lane_id":best["id"]}}

# ---------------------------------------------------------------- Monte Carlo
def trial_outcome(mu_s, press, fatigue, space=1.0):
    _,lanes=eval_frame_from(mu_s,press,fatigue,space)
    ex=[l for l in lanes if l["exists"]]
    # perceive
    perceived=[l for l in ex if rng.random()<l["p_perc"]]
    if not perceived: return ("fail","perceive",0.0)
    # select via softmax
    ev=np.array([l["value"]*l["p_real"]-l["turnover"]*(1-l["p_real"]) for l in perceived])
    mu=mu_s; dq=z(mu["decision_quality"]); ds=z(mu["decision_speed"]); td=0.6+0.8*press
    tau=0.5*math.exp(-0.5*dq)*(1+0.6*max(0,td-ds))
    p=np.exp((ev-ev.max())/max(tau,1e-3)); p=p/p.sum()
    choice=perceived[rng.choice(len(perceived),p=p)]
    # was it a good (progressive) choice?
    if choice["type"]=="hold_retain": return ("fail","select",0.0)
    # realize
    if rng.random()<choice["p_real"]:
        return ("progress" if choice["value"]>=0.6 else "ok","realize",choice["value"])
    else:
        return ("turnover","realize",0.0)

def eval_frame_from(mu, press, fatigue, space=1.0):
    C,lanes=candidate_lanes(); out=[]
    for lid,typ,to,q in lanes:
        if typ=="hold_retain": exists,d=True,0.10
        elif typ in ("driving_run_into_space","one_v_one_dribble"):
            d,clr=difficulty(C,q,press,space); exists=clr>0.4
        else:
            d,clr=difficulty(C,q,press,space); exists=clr>0.8 and q[0]>=C[0]-2
        ndist=sum(1 for dd in defenders.values() if dist(dd,q)<4.0)
        syn=1+0.25*edge_weight(CARRIER,to) if (typ in COOP and to) else 1.0
        out.append({"id":lid,"type":typ,"to":to,"exists":exists,
                    "p_perc":p_perceive(mu,d,press,ndist) if exists else 0,
                    "p_real":p_realize(mu,typ,d,fatigue,syn) if exists else 0,
                    "value":VALUE[typ],"turnover":TURN[typ]})
    return C,out

def sample_caps():
    pl=next(p for p in players if p["id"]==CARRIER)["capacities"]
    return {k:float(np.clip(rng.normal(v["mu"],v["sigma"]),5,98)) for k,v in pl.items()}

CONDITIONS=[
    ("baseline 4v3 · med press",{"press_intensity":0.5,"fatigue_precondition":0.0,"pitch_length":40.0,"numeric_relation":"4v3"}),
    ("high press",{"press_intensity":0.85,"fatigue_precondition":0.0,"pitch_length":40.0,"numeric_relation":"4v3"}),
    ("larger pitch",{"press_intensity":0.5,"fatigue_precondition":0.0,"pitch_length":52.0,"numeric_relation":"4v3"}),
    ("fatigued · high press",{"press_intensity":0.85,"fatigue_precondition":0.6,"pitch_length":40.0,"numeric_relation":"4v3"}),
]
N=6000
def run_condition(press,fat_pre,pitch_len=40.0):
    space=pitch_len/40.0
    realized=0; progressed=0; turnovers=0; failstage={"perceive":0,"select":0,"realize":0}
    loads=[]; tissue=0; traj=np.zeros(6)
    for _ in range(N):
        mu=sample_caps()
        fatigue=float(np.clip(1-0.5*fat_pre-0.02*rng.random(),0.4,1.0))
        outcome,stage,val=trial_outcome(mu,press,fatigue,space)
        if outcome=="progress": realized+=1; progressed+=1
        elif outcome=="ok": progressed+=0
        if outcome=="turnover": turnovers+=1
        if outcome in ("fail","turnover"): failstage[stage]=failstage.get(stage,0)+1
        load=(0.6+0.8*press)*(1+fat_pre); loads.append(load)
        traj+=np.linspace(fat_pre,fat_pre+load*0.15,6)
        if (load>1.1) and (mu["load_tolerance"]<45 or mu["tissue_integrity"]<45) and rng.random()<0.5: tissue+=1
    tot_fail=sum(failstage.values()) or 1
    rr=realized/N
    se=math.sqrt(rr*(1-rr)/N)
    return {"realized_rate":round(rr,3),"progression_odds":round(progressed/N,3),
            "turnover_risk":round(turnovers/N,3),
            "fatigue":{"mean_end_load":round(float(np.mean(loads)),3),"trajectory":[round(x,3) for x in (traj/N)]},
            "tissue_flag_rate":round(tissue/N,3),
            "ci95":{"realized_rate_lo":round(max(0,rr-1.96*se),3),"realized_rate_hi":round(min(1,rr+1.96*se),3)},
            "stage_failures":{k:round(v/tot_fail,3) for k,v in failstage.items()}}

per_cond=[]
for label,cons in CONDITIONS:
    full=dict(CONSTRAINTS); full.update(cons)
    res=run_condition(full["press_intensity"],full["fatigue_precondition"],full["pitch_length"])
    per_cond.append({"label":label,"constraints":full,**res})
mc_result={"scenario_id":scenario["id"],"n_trials":N,"seed":SEED,"per_condition":per_cond}
mc_config={"scenario_id":scenario["id"],"n_trials":N,"seed":SEED,"sample_capacities":True,
           "constraint_grid":[{"label":l,"constraints":c} for l,c in CONDITIONS]}

# ---------------------------------------------------------------- bottleneck (on high-press condition)
COND_LABEL="high press"; PRESS=0.85
def det_realized(mu,press):
    # deterministic expected realized rate of the best progressive lane
    _,lanes=eval_frame_from(mu,press,1.0)
    prog_lanes=[l for l in lanes if l["exists"] and l["value"]>=0.6]
    if not prog_lanes: return 0.0
    # approx: prob perceive*prob realize of the max-EV lane, times a selection factor
    best=max(prog_lanes,key=lambda l:l["value"]*l["p_real"]-l["turnover"]*(1-l["p_real"]))
    return best["p_perc"]*best["p_real"]
base_mu={k:v["mu"] for k,v in next(p for p in players if p["id"]==CARRIER)["capacities"].items()}
base_sig={k:v["sigma"] for k,v in next(p for p in players if p["id"]==CARRIER)["capacities"].items()}
base_rate=det_realized(base_mu,PRESS)
sens=[]
for cap in ALL_CAPS:
    mu2=dict(base_mu); mu2[cap]=min(98,mu2[cap]+base_sig[cap])
    sens.append({"capacity":cap,"delta_rate":round(det_realized(mu2,PRESS)-base_rate,4)})
sens.sort(key=lambda s:s["delta_rate"],reverse=True)
hp=next(c for c in per_cond if c["label"]==COND_LABEL)
sf=hp["stage_failures"]; primary_stage=max(sf,key=sf.get)
primary_cap=sens[0]["capacity"]
STAGE_OF={**{k:"perceive" for k in GROUPS["perception"]},
          **{k:"select" for k in GROUPS["decision"]}}
LABELS={"perceive":"Perception-limited","select":"Decision-limited","realize":"Execution-limited"}
bottleneck={"scenario_id":scenario["id"],"player_id":CARRIER,"condition_label":COND_LABEL,
            "stage_attribution":sf,"capacity_sensitivity":sens[:12],
            "primary_stage":primary_stage,"primary_capacity":primary_cap,
            "severity":round(float(np.clip(sf[primary_stage]+sens[0]["delta_rate"],0,1)),3),
            "label":f"{LABELS[primary_stage]}: {primary_cap} under high press"}

# ---------------------------------------------------------------- prescription (rule library)
RULES={
 "visual_reaction":{"devices":[("blazepod","measure_train"),("dynavision_d2","measure_train"),("senaptec_station","measure")],
   "tests":["senaptec_visuomotor_rt_ms","dynavision_hits_min","blazepod_avg_rt_ms","sim_realized_rate"],
   "task":["2-touch limit to compress decision time","reactive pass cue on light trigger"],
   "env":["reduce feed window (faster service)","add 1 peripheral distractor light"],
   "individual":["scan-before-receive cue","strobe overload blocks (senaptec_strobe)"]},
 "mot_tracking":{"devices":[("neurotracker","measure_train"),("senaptec_station","measure")],
   "tests":["neurotracker_3dmot_threshold","sim_realized_rate"],
   "task":["track 2 runners while receiving"],"env":["increase moving distractors"],"individual":["progressive 3D-MOT load"]},
 "anticipation":{"devices":[("vr_rezzil","measure_train"),("eye_tracking","measure")],
   "tests":["vr_decision_quality","quiet_eye_ms","sim_realized_rate"],
   "task":["occluded-cue recognition drills"],"env":["earlier ball-flight occlusion"],"individual":["pattern-recognition VR blocks"]},
 "decision_speed":{"devices":[("vr_rezzil","measure_train"),("blazepod","train")],
   "tests":["vr_decision_latency_ms","sim_realized_rate"],
   "task":["shot-clock on possession"],"env":["numerical underload 3v3"],"individual":["decision-under-time drills"]},
 "acceleration":{"devices":[("sprint_1080","measure_train"),("freelap_gates","measure"),("optojump","measure")],
   "tests":["0-10m_time_s","fv_profile","sim_realized_rate"],
   "task":["timed third-man run windows"],"env":["larger space to attack"],"individual":["resisted-sprint F-V blocks"]},
 "execution_fidelity":{"devices":[("xsens_mvn","measure_train"),("highspeed_cam","measure")],
   "tests":["coordination_variability","gesture_timing_ms","sim_realized_rate"],
   "task":["constraint on receiving surface"],"env":["variable service angles"],"individual":["representative technical reps"]},
 "first_touch":{"devices":[("highspeed_cam","measure_train"),("xsens_mvn","measure"),("dartfish_hudl","measure")],
   "tests":["first_touch_error_cm","gesture_timing_ms","sim_realized_rate"],
   "task":["directional first-touch out of pressure (2-touch)","receive-on-the-half-turn constraint"],
   "env":["weighted/variable service under a closing defender","reduced control zone"],
   "individual":["representative first-touch reps with high-speed video feedback"]},
}
def prescribe(cap,stage):
    r=RULES.get(cap) or RULES["execution_fidelity"]
    return {"id":f"rx_{CARRIER}_{cap}","player_id":CARRIER,"bottleneck_label":bottleneck["label"],
      "hypothesis":f"Raising {cap} will lift realized progression rate in tight lanes under high press "
                   f"by moving the {stage} stage past its current gate.",
      "constraints":{"task":r["task"],"environment":r["env"],"individual":r["individual"]},
      "devices":[{"device_id":d,"use":u} for d,u in r["devices"]],
      "tests":r["tests"],
      "expected_adaptation":{"capacity":cap,"delta_mu":12.0,"weeks":6,"responder_rate":0.8},
      "transfer_check":"Re-run the 4v3 high-press Monte Carlo with the updated vector and confirm "
                       "realized affordance rate rises; verify transfer in a representative small-sided rep, not only the isolated device test."}
prescription=prescribe(primary_cap,primary_stage)

# ---------------------------------------------------------------- closed loop
def realized_rate_mc(mu_shift,press,fat_pre,n=6000):
    r=0
    for _ in range(n):
        mu={k:float(np.clip(rng.normal(v["mu"]+mu_shift.get(k,0),v["sigma"]),5,98))
            for k,v in next(p for p in players if p["id"]==CARRIER)["capacities"].items()}
        fatigue=float(np.clip(1-0.5*fat_pre,0.4,1.0))
        o,_,_=trial_outcome(mu,press,fatigue)
        if o=="progress": r+=1
    return r/n
R0=realized_rate_mc({},PRESS,0.0)
delta=prescription["expected_adaptation"]["delta_mu"]*prescription["expected_adaptation"]["responder_rate"]
shift={primary_cap:delta}
R1=realized_rate_mc(shift,PRESS,0.0)
# recompute bottleneck primary stage post
post_mu=dict(base_mu); post_mu[primary_cap]=min(98,post_mu[primary_cap]+delta)
post_rate=det_realized(post_mu,PRESS)
post_sens=[]
for cap in ALL_CAPS:
    mu2=dict(post_mu); mu2[cap]=min(98,mu2[cap]+base_sig[cap])
    post_sens.append((cap,det_realized(mu2,PRESS)-post_rate))
post_sens.sort(key=lambda s:s[1],reverse=True)
new_primary=post_sens[0][0]
new_stage={**{k:"perceive" for k in GROUPS["perception"]},**{k:"select" for k in GROUPS["decision"]}}.get(new_primary,"realize")
closed={"player_id":CARRIER,"scenario_id":scenario["id"],"condition_label":COND_LABEL,"prescription_id":prescription["id"],
  "baseline":{"realized_rate":round(R0,3),"bottleneck_label":bottleneck["label"],
              "primary_stage":primary_stage,"primary_capacity":primary_cap},
  "post":{"realized_rate":round(R1,3),
          "bottleneck_label":f"{LABELS[new_stage]}: {new_primary} under high press",
          "primary_stage":new_stage,"primary_capacity":new_primary},
  "delta_realized":round(R1-R0,3),"resolved":new_primary!=primary_cap,
  "capacity_change":{primary_cap:{"before_mu":round(base_mu[primary_cap],1),"after_mu":round(min(98,base_mu[primary_cap]+delta),1)}}}

# ---------------------------------------------------------------- device catalog
catalog={"version":VERSION,"groups":[
 {"id":"biomechanics","name":"Biomechanics & motion capture","devices":[
   {"id":"theia3d","name":"Markerless mocap (Theia3D/KinaTrax)","priority":"differentiator","metrics":["3D joint kinematics","inter-segment coordination","inter-athlete coordination"],"signal_keys":["joint_angles","coordination_intersegment"],"cost_band":"35-80k"},
   {"id":"xsens_mvn","name":"Inertial IMU suit (Xsens MVN)","priority":"core","metrics":["joint angles in field","accelerations","coordination variability/entropy"],"signal_keys":["coordination_var","accel_field"],"cost_band":"15-35k"},
   {"id":"highspeed_cam","name":"High-speed cameras (240-1000fps)","priority":"core","metrics":["2D gesture kinematics","timing","sequence"],"signal_keys":["gesture_timing_ms","angle_sequence"],"cost_band":"5-15k"},
   {"id":"dartfish_hudl","name":"Video 2D (Dartfish/Hudl)","priority":"core","metrics":["manual angles/times"],"signal_keys":["manual_angle"],"cost_band":"1-5k"},
   {"id":"vicon","name":"Optical markers (Vicon) — lab only","priority":"advanced","metrics":["3D kinematics + kinetics gold standard"],"signal_keys":["kinematics_gold"],"cost_band":"80-150k"}]},
 {"id":"force_power","name":"Force, power & neuromuscular","devices":[
   {"id":"vald_ecosystem","name":"VALD (ForceDecks+ForceFrame+NordBord+GroinBar+DynaMo)","priority":"core","metrics":["CMJ/RSI-mod","impulse","L/R asymmetry","max isometric force","eccentric hamstring/adductor force"],"signal_keys":["cmj_cm","rsi_mod","lr_asymmetry_pct","iso_force_n","ecc_hamstring_n"],"cost_band":"35-80k"},
   {"id":"gymaware_vbt","name":"Bar velocity — VBT (GymAware)","priority":"core","metrics":["mean bar velocity","power","velocity loss"],"signal_keys":["bar_velocity_ms","velocity_loss_pct"],"cost_band":"5-15k"},
   {"id":"kbox_flywheel","name":"Flywheel/eccentric (Exxentric kBox Pro)","priority":"differentiator","metrics":["eccentric-concentric power/work"],"signal_keys":["ecc_power_w"],"cost_band":"5-15k"},
   {"id":"sprint_1080","name":"Robotic resistance + sprint (1080 Sprint)","priority":"differentiator","metrics":["force-velocity profile","power","resisted velocity"],"signal_keys":["fv_profile","resisted_velocity_ms"],"cost_band":"15-35k"},
   {"id":"biodex_iso","name":"Isokinetic (Biodex/HUMAC) — RTP","priority":"advanced","metrics":["peak torque by angle","H:Q ratio"],"signal_keys":["peak_torque_nm","hq_ratio"],"cost_band":"35-80k"},
   {"id":"delsys_emg","name":"Surface EMG (Delsys Trigno)","priority":"advanced","metrics":["activation amplitude/timing","co-contraction"],"signal_keys":["emg_timing_ms"],"cost_band":"15-35k"}]},
 {"id":"speed","name":"Speed, acceleration & linear power","devices":[
   {"id":"freelap_gates","name":"Timing gates (Freelap)","priority":"core","metrics":["sprint times/velocity","acceleration per segment"],"signal_keys":["sprint_velocity_ms","accel_segment"],"cost_band":"1-5k"},
   {"id":"optojump","name":"Optojump (Microgate)","priority":"core","metrics":["contact time","jump height","RSI","cadence","stride length"],"signal_keys":["contact_time_ms","rsi","stride_length_m"],"cost_band":"5-15k"},
   {"id":"stalker_radar","name":"Speed radar (Stalker ATS)","priority":"differentiator","metrics":["velocity-time curve","acceleration","max velocity"],"signal_keys":["max_velocity_ms","accel_curve"],"cost_band":"1-5k"}]},
 {"id":"field_load","name":"External/internal field load (tracking)","devices":[
   {"id":"catapult_gps","name":"GPS/GNSS (Catapult/STATSports)","priority":"core","metrics":["total & high-speed distance","accel/decel","PlayerLoad → ACWR"],"signal_keys":["playerload","acwr","hsr_distance_m"],"cost_band":"35-80k"},
   {"id":"polar_team_hr","name":"Team HR (Polar Team Pro)","priority":"core","metrics":["HR","TRIMP","time in zones"],"signal_keys":["trimp","hr_zone_time"],"cost_band":"5-15k"},
   {"id":"kinexon","name":"Indoor local positioning (Kinexon)","priority":"differentiator","metrics":["position","velocity","indoor load"],"signal_keys":["indoor_position","indoor_load"],"cost_band":"35-80k"},
   {"id":"skillcorner","name":"Optical game tracking (SkillCorner/TrackMan)","priority":"differentiator","metrics":["contextual spatiotemporal position","throw/bat/club/ball data"],"signal_keys":["spatiotemporal_pos"],"cost_band":"35-80k"}]},
 {"id":"physiology","name":"Physiology / metabolic","devices":[
   {"id":"cosmed_k5","name":"Gas analyzer / VO2 (COSMED K5)","priority":"differentiator","metrics":["VO2max","ventilatory thresholds","running economy","RER"],"signal_keys":["vo2max","vt1","running_economy"],"cost_band":"35-80k"},
   {"id":"lactate_scout","name":"Lactate (Lactate Scout)","priority":"core","metrics":["lactate concentration","lactate threshold"],"signal_keys":["lactate_mmol","lactate_threshold"],"cost_band":"<1k"},
   {"id":"inbody","name":"Body composition (InBody 770)","priority":"differentiator","metrics":["lean/fat mass","body water","segmental"],"signal_keys":["lean_mass_kg","fat_pct"],"cost_band":"35-80k"},
   {"id":"dexa","name":"Composition gold standard (DEXA) — clinical","priority":"advanced","metrics":["composition + bone mineral density"],"signal_keys":["bmd","composition_gold"],"cost_band":"80-150k"},
   {"id":"refractometer","name":"Hydration (refractometer)","priority":"core","metrics":["urine specific gravity"],"signal_keys":["usg"],"cost_band":"<1k"},
   {"id":"moxy_nirs","name":"Muscle oxygenation NIRS (Moxy)","priority":"advanced","metrics":["SmO2","tHb"],"signal_keys":["smo2","thb"],"cost_band":"1-5k"}]},
 {"id":"recovery","name":"Recovery, sleep & readiness","devices":[
   {"id":"polar_h10","name":"HR/HRV precision ECG band (Polar H10)","priority":"core","metrics":["HR","R-R intervals (ECG)"],"signal_keys":["rr_intervals","hr_ecg"],"cost_band":"1-5k"},
   {"id":"kubios","name":"HRV/load software (Kubios/Firstbeat)","priority":"core","metrics":["rMSSD","SDNN","LF/HF","readiness/recovery"],"signal_keys":["rmssd","sdnn","readiness"],"cost_band":"5-15k"}]},
 {"id":"vision","name":"Vision training & perception-action (differentiator — Dr. Laby)","differentiator":True,"devices":[
   {"id":"senaptec_station","name":"Visual evaluation (Senaptec Sensory Station)","priority":"differentiator","metrics":["dynamic acuity","contrast sensitivity","tracking","visuomotor RT","eye-hand coordination"],"signal_keys":["dynamic_acuity","visuomotor_rt_ms","eye_hand_coord"],"cost_band":"5-15k"},
   {"id":"neurotracker","name":"3D perceptual tracking (NeuroTracker)","priority":"differentiator","metrics":["3D-MOT speed threshold"],"signal_keys":["mot_threshold"],"cost_band":"1-5k"},
   {"id":"eye_tracking","name":"Eye tracking / Quiet Eye (Tobii/Pupil Labs)","priority":"differentiator","metrics":["fixations","gaze","Quiet Eye duration"],"signal_keys":["quiet_eye_ms","fixation_count"],"cost_band":"15-35k"},
   {"id":"senaptec_strobe","name":"Strobe training (Senaptec Strobe)","priority":"core","metrics":["training (no direct metric)"],"signal_keys":[],"cost_band":"<1k"},
   {"id":"blazepod","name":"Reaction lights (FitLight/BlazePod)","priority":"core","metrics":["reaction time","decision speed","hits"],"signal_keys":["reaction_time_ms","decision_speed","hits"],"cost_band":"1-5k"},
   {"id":"dynavision_d2","name":"Visuomotor reaction (Dynavision D2)","priority":"differentiator","metrics":["visuomotor RT","hits/min"],"signal_keys":["visuomotor_rt_ms","hits_min"],"cost_band":"5-15k"},
   {"id":"vr_rezzil","name":"Sport-specific VR (Rezzil/WIN Reality)","priority":"differentiator","metrics":["anticipation","pitch recognition","decision quality"],"signal_keys":["vr_decision_quality","anticipation_score"],"cost_band":"5-15k"}]},
 {"id":"clinical","name":"Clinical / imaging (LATIMED + Human Paradox)","devices":[
   {"id":"msk_ultrasound","name":"Portable MSK ultrasound","priority":"core","metrics":["soft-tissue imaging","injury state","repair tracking"],"signal_keys":["tissue_state","injury_status"],"cost_band":"15-35k"},
   {"id":"mri_latimed","name":"MRI/imaging access (LATIMED network)","priority":"core","metrics":["advanced diagnostic imaging"],"signal_keys":["mri_findings"],"cost_band":"net_new_0"}]}]}

# ---------------------------------------------------------------- write + validate
files={"device_catalog":catalog,"roster":roster,"scenario":scenario,"affordance_eval":aff_eval,
       "montecarlo_config":mc_config,"montecarlo_result":mc_result,"bottleneck":bottleneck,
       "prescription":prescription,"closed_loop_result":closed}
for name,obj in files.items():
    for d in (OUT,COPY):
        with open(os.path.join(d,name+".json"),"w") as f: json.dump(obj,f,indent=2)

print("=== SUMMARY ===")
print("players:",len(players),"caps/player:",len(players[0]["capacities"]))
print("best lane:",best["id"],best["type"],"S=",best["S"],"color=",best["color"])
print("frame realized rate:",aff_eval["kpis"]["realized_affordance_rate"],"progression:",aff_eval["kpis"]["progression_prob"])
print("MC realized by condition:",[(c["label"],c["realized_rate"]) for c in per_cond])
print("stage_failures(high press):",sf)
print("primary stage/cap:",primary_stage,primary_cap,"| top sens:",sens[:3])
print("closed loop R0->R1:",closed["baseline"]["realized_rate"],"->",closed["post"]["realized_rate"],
      "delta:",closed["delta_realized"],"resolved:",closed["resolved"],"new primary:",new_primary)
print("wrote",len(files),"fixtures x2 dirs")

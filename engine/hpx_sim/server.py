# Webapp integration map — the frontend's future ``HttpSource`` swaps its static
# fixture loader for these routes one-for-one (same JSON shapes, same schemas):
#
#   HttpSource.roster()      -> GET /roster        (roster.schema.json)
#   HttpSource.scenario()    -> GET /scenario      (scenario.schema.json)
#   HttpSource.simulate()    -> GET /simulate      (montecarlo_result.schema.json)
#   HttpSource.bottleneck()  -> GET /bottleneck    (bottleneck.schema.json)
#   HttpSource.prescribe()   -> GET /prescribe     (prescription.schema.json)
#   HttpSource.loop()        -> GET /loop          (closed_loop_result.schema.json)
#   HttpSource.teamReport()  -> GET /team-report   (team_report.schema.json, v1.1.0)
#   HttpSource.catalog()     -> GET /catalog       (device_catalog.schema.json)
#
# Every route accepts ``?seed=<int>`` (default hpx_sim.DEFAULT_SEED) and returns
# freshly computed, schema-validated JSON with CORS headers for the Vite dev
# origin, so ``fetch(`${base}/simulate?seed=${seed}`)`` works from localhost:5173.
"""Self-contained HTTP JSON API for the hpx_sim engine (stdlib only).

No FastAPI/uvicorn/flask — just ``http.server``. Run it with:

    python -m hpx_sim.server            # binds 127.0.0.1:8000
    python -m hpx_sim.server 8080       # custom port

(A future ``python -m hpx_sim.cli serve --port 8000`` subcommand should simply
call :func:`serve` from this module.)

Endpoints (all GET, plus OPTIONS preflight):

    /roster       roster                  /bottleneck   bottleneck
    /scenario     scenario                /prescribe    prescription
    /simulate     montecarlo_result       /loop         closed_loop_result
    /catalog      device_catalog          /team-report  team_report (v1.1.0)
    /             route index (this table as JSON)

Determinism: results are pure functions of ``seed`` (all RNG flows through
``paths.make_rng``), so responses for a given seed are byte-stable. A small
in-process cache memoises the pipeline per seed — it can only ever return the
exact bytes a fresh computation would, never stale state.

``/team-report`` resolves ``hpx_sim.cla.team`` lazily at request time (that
module ships with the team-analytics extension, contract v1.1.0). Until it
exists the route answers 501 with a JSON explanation instead of crashing.
"""
import io
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

from . import DEFAULT_SEED
from .io.contract import validate
from . import pipeline

DEFAULT_PORT = 8000
# Vite dev server default origins; echoed back when they match, "*" otherwise
# (every payload here is public demo data, so a permissive fallback is fine).
_VITE_ORIGINS = frozenset({
    "http://localhost:5173", "http://127.0.0.1:5173",
    "http://localhost:4173", "http://127.0.0.1:4173",
})

# ---------------------------------------------------------------------------
# Deterministic per-seed artifact cache
# ---------------------------------------------------------------------------
_CACHE: dict = {}
_CACHE_LOCK = threading.Lock()


def _artifacts(seed: int) -> dict:
    """Return ``pipeline.run_all(seed)``, memoised per seed.

    The pipeline is deterministic, so caching is purely an optimisation: the
    cached dict is exactly what a fresh recomputation would produce.
    """
    with _CACHE_LOCK:
        if seed in _CACHE:
            return _CACHE[seed]
    arts = pipeline.run_all(seed)
    with _CACHE_LOCK:
        _CACHE.setdefault(seed, arts)
        return _CACHE[seed]


class RouteError(Exception):
    """Carries an HTTP status + JSON body for error responses."""

    def __init__(self, status: int, payload: dict):
        super().__init__(payload.get("error", "route error"))
        self.status = status
        self.payload = payload


def _team_report(seed: int) -> dict:
    """Compute the team report via the (optional) ``hpx_sim.cla.team`` module.

    The module is part of the v1.1.0 team-analytics extension and may not be
    present yet; resolve it lazily and fail with a clean 501 if missing.
    """
    try:
        from .cla import team  # noqa: PLC0415 - deliberate lazy import
    except ImportError:
        raise RouteError(501, {
            "error": "team report extension not installed",
            "detail": "hpx_sim.cla.team (contract v1.1.0) is not available in this build",
        })
    fn = None
    for name in ("build_team_report", "gen_team_report", "team_report"):
        fn = getattr(team, name, None)
        if callable(fn):
            break
    if not callable(fn):
        raise RouteError(501, {
            "error": "team report extension has no known entry point",
            "detail": "expected build_team_report/gen_team_report/team_report in hpx_sim.cla.team",
        })
    # Tolerate a few reasonable signatures for the entry point.
    for args, kwargs in (((), {"seed": seed}), ((seed,), {}), ((), {})):
        try:
            result = fn(*args, **kwargs)
        except TypeError:
            continue
        # Entry points that emit multiple artifacts return a dict of them.
        if isinstance(result, dict) and "team_report" in result and "team" not in result:
            return result["team_report"]
        return result
    raise RouteError(501, {
        "error": "team report entry point has an unsupported signature",
        "detail": f"{fn.__module__}.{fn.__name__} accepted none of (seed=), (seed), ()",
    })


# route path -> (schema/artifact name, compute(seed) -> obj)
ROUTES = {
    "/roster":      ("roster",             lambda seed: _artifacts(seed)["roster"]),
    "/scenario":    ("scenario",           lambda seed: _artifacts(seed)["scenario"]),
    "/simulate":    ("montecarlo_result",  lambda seed: _artifacts(seed)["montecarlo_result"]),
    "/bottleneck":  ("bottleneck",         lambda seed: _artifacts(seed)["bottleneck"]),
    "/prescribe":   ("prescription",       lambda seed: _artifacts(seed)["prescription"]),
    "/loop":        ("closed_loop_result", lambda seed: _artifacts(seed)["closed_loop_result"]),
    "/team-report": ("team_report",        _team_report),
    "/catalog":     ("device_catalog",     lambda seed: _artifacts(seed)["device_catalog"]),
}


def _index_payload() -> dict:
    return {
        "service": "hpx_sim engine API",
        "default_seed": DEFAULT_SEED,
        "usage": "GET <route>?seed=<int>",
        "routes": {path: schema for path, (schema, _) in sorted(ROUTES.items())},
    }


def _validate_if_schema(obj, name: str) -> list:
    """Validate ``obj`` against schema ``name``; skip if the schema does not
    exist yet (e.g. team_report before the v1.1.0 contract files land)."""
    try:
        return validate(obj, name)
    except KeyError:
        return []


class EngineAPIHandler(BaseHTTPRequestHandler):
    """GET-only JSON handler over the deterministic hpx_sim pipeline."""

    server_version = "hpx-sim/1.0"
    protocol_version = "HTTP/1.1"

    # -- helpers -----------------------------------------------------------
    def _cors_origin(self) -> str:
        origin = self.headers.get("Origin", "")
        return origin if origin in _VITE_ORIGINS else "*"

    def _send_json(self, status: int, obj) -> None:
        body = json.dumps(obj, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", self._cors_origin())
        self.send_header("Vary", "Origin")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _seed(self, query: dict) -> int:
        raw = query.get("seed", [str(DEFAULT_SEED)])[0]
        try:
            return int(raw)
        except ValueError:
            raise RouteError(400, {"error": f"invalid seed {raw!r}; must be an integer"})

    # -- HTTP verbs ---------------------------------------------------------
    def do_OPTIONS(self) -> None:  # CORS preflight
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", self._cors_origin())
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "86400")
        self.send_header("Vary", "Origin")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        try:
            if path == "/":
                self._send_json(200, _index_payload())
                return
            if path not in ROUTES:
                self._send_json(404, {
                    "error": f"unknown route {path!r}",
                    "routes": sorted(ROUTES),
                })
                return
            schema_name, compute = ROUTES[path]
            seed = self._seed(parse_qs(parsed.query))
            obj = compute(seed)
            errors = _validate_if_schema(obj, schema_name)
            if errors:
                self._send_json(500, {
                    "error": f"{schema_name} failed contract validation",
                    "validation_errors": errors[:20],
                })
                return
            self._send_json(200, obj)
        except RouteError as exc:
            self._send_json(exc.status, exc.payload)
        except BrokenPipeError:
            pass  # client went away mid-response
        except Exception as exc:  # never let the handler thread die silently
            try:
                self._send_json(500, {"error": f"{type(exc).__name__}: {exc}"})
            except Exception:
                pass

    def log_message(self, fmt, *args):  # quiet, single-line access log
        print(f"[hpx-sim] {self.address_string()} {fmt % args}")


def serve(port: int = DEFAULT_PORT, host: str = "127.0.0.1") -> None:
    """Bind and serve forever (Ctrl-C to stop)."""
    httpd = ThreadingHTTPServer((host, port), EngineAPIHandler)
    print(f"hpx-sim engine API on http://{host}:{port}  (routes: {', '.join(sorted(ROUTES))})")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


# ---------------------------------------------------------------------------
# In-process smoke-test hook (no socket binding needed)
# ---------------------------------------------------------------------------
class _FakeSocket:
    """Duck-typed socket so the handler can be exercised without networking."""

    def __init__(self, request_bytes: bytes):
        self._rfile = io.BytesIO(request_bytes)
        self.out = io.BytesIO()

    def makefile(self, mode, *args, **kwargs):
        return self._rfile if "r" in mode else self.out

    def sendall(self, data):
        self.out.write(data)

    def close(self):
        pass


def handle_request_bytes(raw: bytes) -> bytes:
    """Feed a raw HTTP request through :class:`EngineAPIHandler` in-process
    and return the raw response bytes. Used by tests / smoke checks."""
    sock = _FakeSocket(raw)
    EngineAPIHandler(sock, ("127.0.0.1", 0), None)
    return sock.out.getvalue()


if __name__ == "__main__":
    import sys
    serve(int(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PORT)

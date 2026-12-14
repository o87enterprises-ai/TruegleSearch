"""
Truegle OSINT service — Python + optional Go OSINT packages behind a Bearer-authed HTTP API.

Supports:
  - Phone:    phonenumbers (offline carrier + geocoding) + PhoneInfoga CLI/REST (optional)
  - Email:    holehe (~120 sites) + GHunt (Google account, needs creds) + Mosint CLI (optional)
  - Username: Sherlock (fast 400+ sites) + Maigret (deep ranked sites)
  - Domain:   dnstwist (lookalike / typosquat resolution)

Every endpoint is bounded by `budget_ms`, validates inputs strictly, and returns
HTTP 200 `{ ok: false, error }` for upstream/tool unavailability so the Node backend
can treat each lookup as an independent settled promise.
"""

import asyncio
import json
import logging
import os
import re
import shutil
import tempfile
import time
from pathlib import Path
from typing import List, Optional

import httpx
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

VERSION = "1.1.0"

TOKEN = os.environ.get("OSINT_SERVICE_TOKEN", "")
PHONEINFOGA_URL = os.environ.get("PHONEINFOGA_URL", "").rstrip("/")
PHONEINFOGA_BIN = os.environ.get("PHONEINFOGA_BIN") or shutil.which("phoneinfoga") or ""
MOSINT_BIN = os.environ.get("MOSINT_BIN") or shutil.which("mosint") or ""
SHERLOCK_BIN = os.environ.get("SHERLOCK_BIN") or shutil.which("sherlock") or ""
GHUNT_BIN = os.environ.get("GHUNT_BIN") or shutil.which("ghunt") or ""

RE_EMAIL = re.compile(r"^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$")
RE_USERNAME = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,38}$")
RE_DOMAIN = re.compile(r"^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$", re.I)
RE_PHONE = re.compile(r"^\+?[\d(][\d\s().-]{6,24}$")

app = FastAPI(title="Truegle OSINT", version=VERSION)


def auth(header: Optional[str]) -> None:
    if not TOKEN:
        raise HTTPException(503, "OSINT_SERVICE_TOKEN is not configured")
    if header != f"Bearer {TOKEN}":
        raise HTTPException(401, "unauthorized")


def has_mod(mod: str) -> bool:
    try:
        __import__(mod)
        return True
    except Exception:
        return False


def has_ghunt_creds() -> bool:
    creds_dir = os.environ.get("GHUNT_CREDS_DIR") or os.path.join(os.path.expanduser("~"), ".malfrats")
    return Path(creds_dir).exists() and any(Path(creds_dir).rglob("*creds*"))


async def run_subprocess(cmd: List[str], timeout_s: float) -> tuple[int, str, str]:
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=timeout_s)
        return (
            proc.returncode or 0,
            stdout_b.decode("utf-8", errors="replace"),
            stderr_b.decode("utf-8", errors="replace"),
        )
    except asyncio.TimeoutError:
        try:
            proc.kill()
            await proc.wait()
        except Exception:
            pass
        raise


# ── models ──────────────────────────────────────────────────────────────────
class EmailReq(BaseModel):
    email: str
    budget_ms: int = Field(20000, ge=1000, le=120000)
    tools: Optional[List[str]] = None


class UserReq(BaseModel):
    username: str
    limit: int = Field(80, ge=1, le=500)
    budget_ms: int = Field(25000, ge=1000, le=120000)
    tools: Optional[List[str]] = None


class PhoneReq(BaseModel):
    phone: str
    region: Optional[str] = None
    tools: Optional[List[str]] = None
    budget_ms: int = Field(20000, ge=1000, le=120000)


class DomainReq(BaseModel):
    domain: str
    limit: int = Field(40, ge=1, le=200)
    budget_ms: int = Field(20000, ge=1000, le=120000)


@app.get("/health")
def health():
    return {
        "ok": True,
        "version": VERSION,
        "authConfigured": bool(TOKEN),
        "tools": {
            "phonenumbers": has_mod("phonenumbers"),
            "phoneinfoga": bool(PHONEINFOGA_URL or PHONEINFOGA_BIN),
            "sherlock": bool(SHERLOCK_BIN or has_mod("sherlock_project") or has_mod("sherlock")),
            "maigret": has_mod("maigret"),
            "holehe": has_mod("holehe"),
            "ghunt": bool(GHUNT_BIN or has_mod("ghunt")),
            "ghuntConfigured": has_ghunt_creds(),
            "mosint": bool(MOSINT_BIN),
            "dnstwist": has_mod("dnstwist"),
        },
    }


# ── phone: offline phonenumbers + optional PhoneInfoga ──────────────────────
async def _phoneinfoga_rest(e164: str, timeout_s: float) -> dict:
    if not PHONEINFOGA_URL:
        return {"ok": False, "configured": False, "error": "PHONEINFOGA_URL not set"}
    try:
        async with httpx.AsyncClient(timeout=timeout_s) as client:
            val_res = await client.post(f"{PHONEINFOGA_URL}/api/v2/numbers/validate", json={"number": e164})
            local_res = await client.post(f"{PHONEINFOGA_URL}/api/v2/scanners/local", json={"number": e164})
            scanners = {}
            if local_res.status_code == 200:
                scanners["local"] = local_res.json()
            for scanner in ("numverify", "googlesearch", "ovh"):
                try:
                    sr = await client.post(f"{PHONEINFOGA_URL}/api/v2/scanners/{scanner}", json={"number": e164})
                    if sr.status_code == 200:
                        scanners[scanner] = sr.json()
                except Exception:
                    pass
            return {
                "ok": val_res.status_code == 200 or bool(scanners),
                "source": "rest",
                "validation": val_res.json() if val_res.status_code == 200 else None,
                "scanners": scanners,
            }
    except Exception as e:
        return {"ok": False, "source": "rest", "error": str(e)}


async def _phoneinfoga_cli(e164: str, timeout_s: float) -> dict:
    if not PHONEINFOGA_BIN:
        return {"ok": False, "configured": False, "error": "phoneinfoga binary not installed"}
    try:
        code, stdout, stderr = await run_subprocess([PHONEINFOGA_BIN, "scan", "-n", e164], timeout_s)
        lines = [ln.strip() for ln in stdout.splitlines() if ln.strip()]
        if code != 0 and not lines:
            return {"ok": False, "source": "cli", "error": (stderr or "phoneinfoga scan failed")[:200]}
        return {"ok": True, "source": "cli", "raw": "\n".join(lines[:60]), "lines": lines[:60]}
    except asyncio.TimeoutError:
        return {"ok": False, "source": "cli", "error": "timeout"}
    except Exception as e:
        return {"ok": False, "source": "cli", "error": str(e)}


@app.post("/phone")
async def phone(req: PhoneReq, authorization: Optional[str] = Header(None)):
    auth(authorization)
    raw = (req.phone or "").strip()
    if not RE_PHONE.match(raw):
        return {"ok": False, "error": "invalid phone"}

    want = set(req.tools or ["phonenumbers", "phoneinfoga"])
    region = (req.region or "US").upper()
    out: dict = {"ok": True}
    e164 = raw

    if "phonenumbers" in want:
        try:
            import phonenumbers
            from phonenumbers import PhoneNumberType, carrier, geocoder, number_type

            parsed = phonenumbers.parse(raw, None if raw.startswith("+") else region)
            e164 = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
            kind = {
                PhoneNumberType.MOBILE: "mobile",
                PhoneNumberType.FIXED_LINE: "fixed_line",
                PhoneNumberType.FIXED_LINE_OR_MOBILE: "fixed_line_or_mobile",
                PhoneNumberType.VOIP: "voip",
                PhoneNumberType.TOLL_FREE: "toll_free",
                PhoneNumberType.PREMIUM_RATE: "premium_rate",
            }.get(number_type(parsed), "unknown")

            out.update({
                "valid": phonenumbers.is_valid_number(parsed),
                "possible": phonenumbers.is_possible_number(parsed),
                "e164": e164,
                "international": phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.INTERNATIONAL),
                "country": phonenumbers.region_code_for_number(parsed),
                "country_code": parsed.country_code,
                "carrier": carrier.name_for_number(parsed, "en") or None,
                "location": geocoder.description_for_number(parsed, "en") or None,
                "line_type": kind,
                "assumed_region": None if raw.startswith("+") else region,
            })
        except Exception as e:
            out["phonenumbers_error"] = str(e)

    if "phoneinfoga" in want:
        timeout_s = max(3.0, req.budget_ms / 1000.0)
        if PHONEINFOGA_URL:
            out["phoneinfoga"] = await _phoneinfoga_rest(e164, timeout_s)
        elif PHONEINFOGA_BIN:
            out["phoneinfoga"] = await _phoneinfoga_cli(e164, timeout_s)
        else:
            out["phoneinfoga"] = {"ok": False, "configured": False, "error": "phoneinfoga not installed"}

    return out


# ── email: holehe + optional GHunt + optional Mosint ────────────────────────
async def _run_holehe(addr: str, budget_ms: int) -> dict:
    started = time.monotonic()
    try:
        from holehe.core import get_functions, import_submodules
    except Exception as e:
        return {"ok": False, "error": f"holehe unavailable: {e}"}

    out: list = []
    try:
        modules = import_submodules("holehe.modules")
        funcs = get_functions(modules)
        async with httpx.AsyncClient(timeout=10) as client:
            tasks = [f(addr, client, out) for f in funcs]
            _, pending = await asyncio.wait(
                [asyncio.create_task(t) for t in tasks],
                timeout=budget_ms / 1000,
            )
            for p in pending:
                p.cancel()
        partial = len(pending) > 0
    except Exception as e:
        return {"ok": False, "error": str(e)}

    found = [r for r in out if r.get("exists") is True]
    return {
        "ok": True,
        "checked": len(out),
        "blocked": sum(1 for r in out if r.get("rateLimit")),
        "blockedSites": sorted({r.get("name") for r in out if r.get("rateLimit") and r.get("name")}),
        "found": [
            {
                "site": r.get("name"),
                "exists": True,
                # Recovery email/phone fragments are deliberately not returned: this
                # is reachable from a public page and the address may not be the caller's.
            }
            for r in found
        ],
        "partial": partial,
        "took_ms": int((time.monotonic() - started) * 1000),
    }


async def _run_ghunt(addr: str, budget_ms: int) -> dict:
    if not (GHUNT_BIN or has_mod("ghunt")):
        return {"ok": False, "configured": False, "error": "ghunt not installed"}
    if not has_ghunt_creds():
        return {"ok": False, "configured": False, "error": "ghunt session not configured (run ghunt login)"}

    tmp_fd, tmp_path = tempfile.mkstemp(prefix="ghunt_", suffix=".json")
    os.close(tmp_fd)
    try:
        cmd = [GHUNT_BIN, "email", addr, "--json", tmp_path] if GHUNT_BIN else ["python3", "-m", "ghunt", "email", addr, "--json", tmp_path]
        code, stdout, stderr = await run_subprocess(cmd, max(5.0, budget_ms / 1000.0))
        if Path(tmp_path).exists() and Path(tmp_path).stat().st_size > 0:
            data = json.loads(Path(tmp_path).read_text(encoding="utf-8", errors="replace"))
            return {"ok": True, "data": data}
        return {"ok": code == 0, "raw": (stdout or stderr).strip()[:1000]}
    except asyncio.TimeoutError:
        return {"ok": False, "error": "timeout"}
    except Exception as e:
        return {"ok": False, "error": str(e)}
    finally:
        try:
            os.unlink(tmp_path)
        except Exception:
            pass


async def _run_mosint(addr: str, budget_ms: int) -> dict:
    if not MOSINT_BIN:
        return {"ok": False, "configured": False, "error": "mosint binary not installed"}
    try:
        code, stdout, stderr = await run_subprocess([MOSINT_BIN, addr], max(5.0, budget_ms / 1000.0))
        text = (stdout or "").strip()
        if code != 0 and not text:
            return {"ok": False, "error": (stderr or "mosint failed")[:200]}
        return {"ok": True, "raw": text[:4000]}
    except asyncio.TimeoutError:
        return {"ok": False, "error": "timeout"}
    except Exception as e:
        return {"ok": False, "error": str(e)}


@app.post("/email")
async def email(req: EmailReq, authorization: Optional[str] = Header(None)):
    auth(authorization)
    addr = (req.email or "").strip().lower()
    if not RE_EMAIL.match(addr):
        return {"ok": False, "error": "invalid email"}

    want = set(req.tools or ["holehe", "ghunt", "mosint"])
    coros = {}
    if "holehe" in want:
        coros["holehe"] = _run_holehe(addr, req.budget_ms)
    if "ghunt" in want:
        coros["ghunt"] = _run_ghunt(addr, req.budget_ms)
    if "mosint" in want:
        coros["mosint"] = _run_mosint(addr, req.budget_ms)

    results = dict(zip(coros.keys(), await asyncio.gather(*coros.values())))
    holehe_res = results.get("holehe") or {}
    return {
        "ok": True,
        "email": addr,
        # Preserve top-level holehe fields for compatibility with v1 contract
        "checked": holehe_res.get("checked", 0),
        "found": holehe_res.get("found", []),
        "partial": holehe_res.get("partial", False),
        "holehe": holehe_res,
        "ghunt": results.get("ghunt"),
        "mosint": results.get("mosint"),
    }


# ── username: Sherlock (fast sweep) + Maigret (deep ranked sweep) ───────────
async def _run_sherlock(handle: str, budget_ms: int) -> dict:
    started = time.monotonic()
    cmd_base = [SHERLOCK_BIN] if SHERLOCK_BIN else (["python3", "-m", "sherlock_project"] if has_mod("sherlock_project") else None)
    if not cmd_base:
        return {"ok": False, "configured": False, "error": "sherlock unavailable"}

    # Read line by line so a sweep that runs past the budget still returns what it found.
    found = []
    partial = False
    with tempfile.TemporaryDirectory(prefix="sherlock_") as tmpdir:
        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd_base, handle, "--print-found", "--no-color", "--timeout", "5", "--folderoutput", tmpdir,
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
                env={**os.environ, "PYTHONUNBUFFERED": "1", "PYTHONUTF8": "1"},
            )

            async def collect():
                async for raw in proc.stdout:
                    m = re.match(r"^\[\+\]\s+([^:]+):\s+(https?://\S+)", raw.decode("utf-8", errors="replace").strip())
                    if m:
                        found.append({"site": m.group(1).strip(), "url": m.group(2).strip(), "tool": "sherlock"})
                await proc.wait()

            try:
                await asyncio.wait_for(collect(), timeout=max(5.0, budget_ms / 1000.0))
            except asyncio.TimeoutError:
                partial = True
                proc.kill()
                await proc.wait()
        except Exception as e:
            return {"ok": False, "found": [], "error": str(e)}

    return {
        "ok": bool(found) or (not partial and proc.returncode == 0),
        "found": found,
        "partial": partial,
        "took_ms": int((time.monotonic() - started) * 1000),
    }


async def _run_maigret(handle: str, limit: int, budget_ms: int) -> dict:
    started = time.monotonic()
    try:
        import maigret
        from maigret.sites import MaigretDatabase
    except Exception as e:
        return {"ok": False, "found": [], "error": f"maigret unavailable: {e}"}

    try:
        db = MaigretDatabase().load_from_path(
            os.path.join(os.path.dirname(maigret.__file__), "resources/data.json")
        )
        sites = db.ranked_sites_dict(top=limit)
        results = await asyncio.wait_for(
            maigret.search(
                username=handle,
                site_dict=sites,
                timeout=10,
                logger=logging.getLogger("maigret"),
                no_progressbar=True,
            ),
            timeout=budget_ms / 1000,
        )
        found = []
        for site, data in (results or {}).items():
            status = data.get("status")
            if status and getattr(status, "status", None) and str(status.status).upper().endswith("CLAIMED"):
                found.append({"site": site, "url": data.get("url_user"), "tool": "maigret"})
        return {
            "ok": True,
            "checked": len(results or {}),
            "found": found,
            "partial": False,
            "took_ms": int((time.monotonic() - started) * 1000),
        }
    except asyncio.TimeoutError:
        return {
            "ok": True,
            "checked": 0,
            "found": [],
            "partial": True,
            "note": "budget exhausted before any site answered",
            "took_ms": int((time.monotonic() - started) * 1000),
        }
    except Exception as e:
        return {"ok": False, "found": [], "error": str(e)}


@app.post("/username")
async def username(req: UserReq, authorization: Optional[str] = Header(None)):
    auth(authorization)
    handle = (req.username or "").strip()
    if not RE_USERNAME.match(handle):
        return {"ok": False, "error": "invalid username"}

    want = set(req.tools or ["sherlock", "maigret"])
    coros = {}
    if "sherlock" in want:
        coros["sherlock"] = _run_sherlock(handle, req.budget_ms)
    if "maigret" in want:
        coros["maigret"] = _run_maigret(handle, req.limit, req.budget_ms)

    results = dict(zip(coros.keys(), await asyncio.gather(*coros.values())))
    sher = results.get("sherlock") or {}
    maig = results.get("maigret") or {}

    # Merge + dedupe by URL while keeping source tool attribution
    seen_urls = set()
    merged = []
    for item in [*(sher.get("found") or []), *(maig.get("found") or [])]:
        u = (item.get("url") or "").strip()
        if not u or u in seen_urls:
            continue
        seen_urls.add(u)
        merged.append(item)

    return {
        "ok": True,
        "username": handle,
        "checked": maig.get("checked", 0),
        "found": merged,
        "partial": bool(sher.get("partial") or maig.get("partial")),
        "sherlock": results.get("sherlock"),
        "maigret": results.get("maigret"),
    }


# ── domain: lookalikes that actually resolve ─────────────────────────────────
@app.post("/domain")
def domain(req: DomainReq, authorization: Optional[str] = Header(None)):
    auth(authorization)
    started = time.monotonic()
    try:
        import dnstwist
    except Exception as e:
        return {"ok": False, "error": f"dnstwist unavailable: {e}"}

    name = (req.domain or "").strip().lower()
    if not RE_DOMAIN.match(name):
        return {"ok": False, "error": "invalid domain"}

    try:
        fuzz = dnstwist.Fuzzer(name)
        fuzz.generate()
        candidates = [d for d in fuzz.domains if d.get("fuzzer") != "*original"][: req.limit]
        registered = []
        for d in candidates:
            if (time.monotonic() - started) * 1000 > req.budget_ms:
                return {
                    "ok": True,
                    "domain": name,
                    "checked": len(registered),
                    "registered": registered,
                    "partial": True,
                    "took_ms": int((time.monotonic() - started) * 1000),
                }
            try:
                import socket

                addr = socket.gethostbyname(d["domain"])
                registered.append({"domain": d["domain"], "dns_a": addr, "fuzzer": d.get("fuzzer")})
            except Exception:
                pass
    except Exception as e:
        return {"ok": False, "error": str(e)}

    return {
        "ok": True,
        "domain": name,
        "checked": len(candidates),
        "registered": registered,
        "partial": False,
        "took_ms": int((time.monotonic() - started) * 1000),
    }

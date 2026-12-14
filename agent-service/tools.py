"""Tools bound to the sub-agents."""
import json, os, re, pathlib
import httpx
from langchain_core.tools import tool

R = json.loads((pathlib.Path(__file__).parent / "rules.json").read_text())
FREE = {"gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "ymail.com", "hotmail.com",
        "outlook.com", "live.com", "msn.com", "proton.me", "protonmail.com"}

def scam_flags(text: str) -> dict:
    norm = " ".join(text.split())
    compact = re.sub(r"\s", "", norm.lower())
    hit = lambda k: any(re.search(p, s, re.I | re.A) for p in R[k] for s in (norm, compact))
    domains = [d.lower() for d in re.findall(r"[\w.%+-]+@([a-z0-9.-]+\.[a-z]{2,})", text, re.I)]
    corporate = any(d not in FREE for d in domains)
    link = re.search(r"https?://(?!wa\.me/|api\.whatsapp\.com/|chat\.whatsapp\.com/)[a-z0-9.-]+\.[a-z]{2,}", text, re.I)
    company = (corporate
        or re.search(r"\b(?i:company|employer|organization)\s*:\s*(?!(?i:not\s*specified|n/a|none|confidential|reputed))[A-Za-z0-9][A-Za-z0-9 &.,'-]{2,}", text)
        or re.search(r"\b[A-Z][A-Za-z0-9&'-]+\s+(Pvt\.?\s*Ltd\.?|Private\s+Limited|Ltd\.?|Technologies|Systems|Labs|Studios|Digital|Solutions|Bank|Group|Network|Analytics|Works|Holdings|Services)\b", text))
    checks = [
        ("asks for money", "high", hit("MONEY_PAYMENT")),
        ("requests CNIC/bank/OTP", "high", hit("SENSITIVE_ID")),
        ("unrealistic pay", "high", hit("UNREALISTIC_PAY")),
        ("asks to forward/invite", "high", hit("FORWARD_SHARE")),
        ("free email contact", "medium", any(d in FREE for d in domains) and not corporate),
        ("WhatsApp-only contact", "medium", "whatsapp" in compact or "wa.me" in compact) ,
        ("urgency pressure", "medium", hit("URGENCY")),
        ("no company name", "low", not company),
    ]
    checks[5] = (checks[5][0], "medium", checks[5][2] and not corporate and not link)
    flags = [{"flag": f, "severity": s} for f, s, on in checks if on]
    sev = [f["severity"] for f in flags]
    risk = "high" if "high" in sev or sev.count("medium") >= 2 else "medium" if "medium" in sev else "low"
    return {"risk": risk, "flags": flags}

def norm_skill(s: str) -> str:
    s = s.strip().lower()
    if s in R["aliases"]:
        return R["aliases"][s]
    s = " ".join(re.sub(r"[^a-z0-9#+/\s]", " ", s.replace(".js", "")).split())
    return R["aliases"].get(s, s)

@tool
def check_scam(job_text: str) -> dict:
    """Run Pakistani job-scam rules on a job ad or recruiter message."""
    return scam_flags(job_text)

@tool
def match_skills(cv_skills: list[str], job_skills: list[str]) -> dict:
    """Compare a candidate's skills with a job's required skills."""
    have, need = {norm_skill(s) for s in cv_skills}, {norm_skill(s) for s in job_skills}
    if not need:
        return {"error": "No job skills given."}
    return {"score": round(100 * len(have & need) / len(need)),
            "matched": sorted(have & need), "missing": sorted(need - have)}

@tool
def search_jobs(role: str, location: str = "Pakistan") -> dict:
    """Search live job openings."""
    key = os.getenv("JOOBLE_API_KEY")
    if not key:
        return {"error": "Job search is off: JOOBLE_API_KEY is not set."}
    try:
        r = httpx.post(f"https://pk.jooble.org/api/{key}", json={"keywords": role, "location": location}, timeout=15)
        r.raise_for_status()
        return {"jobs": [{k: j.get(k) for k in ("title", "company", "location", "link")} for j in r.json().get("jobs", [])[:5]]}
    except Exception:  # never echo the URL, it contains the key
        return {"error": "Job search failed. Try again later."}

@tool
def interview_question_plan(role: str) -> list[str]:
    """Get the structure of a mock interview for a role."""
    return [f"Introduce yourself for the {role} role", f"Why {role}?", "A project you built",
            f"A core technical question for {role}", "A problem you solved", "Teamwork",
            "A weakness you are improving", "Questions for the interviewer"]

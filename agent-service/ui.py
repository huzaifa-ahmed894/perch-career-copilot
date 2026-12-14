"""Streamlit chat that shows which agent and tool handle each request."""
import json, os, uuid
import httpx, streamlit as st

API = os.getenv("API_URL", "http://localhost:8000")
st.set_page_config(page_title="Perch agents")
st.title("Perch agents")
s = st.session_state
s.setdefault("thread", str(uuid.uuid4()))
s.setdefault("chat", [])
if st.sidebar.button("New conversation"):
    s.thread, s.chat = str(uuid.uuid4()), []
st.sidebar.markdown("Try:\n- Is this job safe? Send 2000 registration fee on Easypaisa\n- I know React and Python. Match me to a job needing React, SQL\n- Practice an interview for a junior AI engineer")

def show(role, text, note=""):
    with st.chat_message(role):
        if note:
            st.caption(note)
        st.write(text)

for m in s.chat:
    show(*m)

if msg := st.chat_input("Ask about jobs, scams or interviews"):
    s.chat.append(("user", msg, ""))
    show("user", msg)
    agent, tools, reply = "", [], ""
    with st.status("Supervisor is routing...") as status:
        try:
            with httpx.stream("POST", f"{API}/chat/stream", json={"message": msg, "thread_id": s.thread}, timeout=90,
                              headers={"X-Agent-Secret": os.getenv("AGENT_SECRET", "")}) as r:
                r.raise_for_status()
                for line in r.iter_lines():
                    if not line.startswith("data: "):
                        continue
                    e = json.loads(line[6:])
                    if "agent" in e:
                        agent = e["agent"]
                        status.update(label=f"{agent} is working...")
                    if "tool" in e:
                        tools.append(e["tool"])
                        st.write(f"Tool: {e['tool']}")
                    reply = e.get("reply") or e.get("error") or reply
        except httpx.HTTPError:
            reply = "Could not reach the backend. Is FastAPI running?"
        status.update(label="Done", state="complete")
    note = f"Agent: {agent} | Tools: {', '.join(tools) or 'none'}" if agent else ""
    s.chat.append(("assistant", reply or "No reply.", note))
    show(*s.chat[-1])

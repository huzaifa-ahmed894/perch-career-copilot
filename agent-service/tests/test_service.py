import json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parents[1]))
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage
from fastapi.testclient import TestClient
import main, graph, tools

class Fake(GenericFakeChatModel):
    def bind_tools(self, t, **k): return self
    def with_structured_output(self, schema, **k):
        class R:
            def invoke(_, m): return schema(agent="scam_agent")
        return R()

def test_routing_tools_memory(monkeypatch):
    call = AIMessage("", tool_calls=[{"name": "check_scam", "args": {"job_text": "pay registration fee"}, "id": "1"}])
    g = graph.build_graph(Fake(messages=iter([call, AIMessage("High risk."), call.model_copy(update={"tool_calls": [{**call.tool_calls[0], "id": "2"}]}), AIMessage("Still high.")])))
    monkeypatch.setattr(main, "graph", lambda: g)
    c = TestClient(main.app)
    body = {"message": "is it safe", "thread_id": "thread-123"}
    r = c.post("/chat", json=body).json()
    assert r == {"reply": "High risk.", "agent": "scam_agent", "tools": ["check_scam"]}
    s = c.post("/chat/stream", json=body).text
    assert "scam_agent" in s and "check_scam" in s and "Still high." in s
    assert len([m for m in g.get_state({"configurable": {"thread_id": "thread-123"}}).values["messages"] if m.type == "human"]) == 2

def test_skills():
    assert tools.match_skills.invoke({"cv_skills": ["ReactJS"], "job_skills": ["react", "SQL"]})["score"] == 50

def test_scam_rules_match_app_cases():
    cases = json.loads((pathlib.Path(__file__).parents[2] / "tests/scam_cases.json").read_text())
    bad = [(c["id"], c["expectedRisk"]) for c in cases if tools.scam_flags(c["text"])["risk"] != c["expectedRisk"]]
    assert not bad

def test_secret_required(monkeypatch):
    monkeypatch.setenv("AGENT_SECRET", "s3cret")
    assert TestClient(main.app).get("/history/thread-123").status_code == 401

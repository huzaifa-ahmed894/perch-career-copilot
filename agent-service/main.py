"""FastAPI backend for the Perch agent service."""
import json, logging, os, sqlite3
from functools import lru_cache
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from langchain_core.messages import HumanMessage
from langgraph.checkpoint.sqlite import SqliteSaver
from graph import build_graph

load_dotenv()
app = FastAPI(title="Perch Agent Service")

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    thread_id: str = Field(min_length=8, max_length=64)
    profile: str = Field(default="", max_length=1500)

class ChatResponse(BaseModel):
    reply: str
    agent: str
    tools: list[str]

@lru_cache
def graph():
    from langchain_google_genai import ChatGoogleGenerativeAI
    return build_graph(ChatGoogleGenerativeAI(model=os.getenv("GEMINI_TEXT_MODEL", "gemini-3.1-flash-lite"),
                                              google_api_key=os.environ["GEMINI_API_KEY"],
                                              max_output_tokens=800),
                       SqliteSaver(sqlite3.connect(os.getenv("CHAT_DB", "chats.db"), check_same_thread=False)))

def run(req: ChatRequest) -> ChatResponse:
    out = graph().invoke({"messages": [HumanMessage(req.message)]},
                         {"configurable": {"thread_id": req.thread_id, "profile": req.profile}, "recursion_limit": 12})
    msgs = out["messages"]
    start = max(i for i, m in enumerate(msgs) if m.type == "human")
    tools = [m.name for m in msgs[start:] if m.type == "tool"]
    return ChatResponse(reply=str(msgs[-1].text),
                        agent=out["agent"], tools=tools)

@app.get("/health")
def health():
    return {"ok": True}

@app.post("/chat", response_model=ChatResponse)
def chat(req: ChatRequest):
    try:
        return run(req)
    except Exception:
        logging.exception("chat failed")
        raise HTTPException(502, "The AI service failed. Please try again.")

@app.post("/chat/stream")
def chat_stream(req: ChatRequest):
    """SSE: reports the active agent and tools as they run, then the reply."""
    def events():
        send = lambda d: f"data: {json.dumps(d)}\n\n"
        try:
            cfg = {"configurable": {"thread_id": req.thread_id, "profile": req.profile}, "recursion_limit": 12}
            for ns, update in graph().stream({"messages": [HumanMessage(req.message)]}, cfg,
                                             stream_mode="updates", subgraphs=True):
                for node, data in update.items():
                    if node == "supervisor":
                        yield send({"agent": data["agent"]})
                    for m in (data or {}).get("messages", []) if ns else []:
                        for call in getattr(m, "tool_calls", []):
                            yield send({"tool": call["name"]})
                        if m.type == "ai" and not m.tool_calls:
                            text = str(m.text)
                            yield send({"reply": text})
        except Exception:
            logging.exception("stream failed")
            yield send({"error": "The AI service failed. Please try again."})
    return StreamingResponse(events(), media_type="text/event-stream")

@app.get("/history/{thread_id}")
def history(thread_id: str):
    msgs = graph().get_state({"configurable": {"thread_id": thread_id}}).values.get("messages", [])
    return [{"from": "you" if m.type == "human" else "agent", "text": str(m.text)}
            for m in msgs if m.type == "human" or (m.type == "ai" and str(m.text))]

@app.delete("/history/{thread_id}")
def clear_history(thread_id: str):
    graph().checkpointer.delete_thread(thread_id)
    return {"ok": True}

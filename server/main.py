"""Single-worker, synthetic, in-memory dependency fixtures for the H5 only."""
from __future__ import annotations

import asyncio
import gzip
import hashlib
import hmac
import json
import re
import secrets
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, Header, Request, Response, Security
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.security import APIKeyHeader
from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator
from starlette.exceptions import HTTPException as HTTPError

FieldName = Literal["name_token", "birth_ym", "area_text", "job_type",
                    "has_ebike", "start_text", "experience_text"]
Channel = Literal["poster", "link", "campus"]
Action = Literal["show_stations", "booking_confirmed", "handoff", "end_minor"]
EventType = Literal["candidate.created", "candidate.updated", "candidate.completed",
                    "booking.created", "booking.cancelled", "handoff.requested"]
CHOICES = {
    "name_token": ("小风", "阿屿", "小棠"),
    "birth_ym": ("1998-03", "2001-08", "1995-06"),
    "area_text": ("蒲帆街道", "青穗街道", "镜湖街道"),
    "job_type": ("全职", "兼职", "未决定"),
    "has_ebike": ("有", "没有", "不确定"),
    "start_text": ("明天", "下周", "时间待定"),
    "experience_text": ("无经验", "半年", "两年以上"),
}
QUESTIONS = (
    "想让我怎么称呼你？", "请选择示例出生年月。", "你想在哪个街道附近了解站点？",
    "倾向哪种工作方式？", "是否有电动车？", "希望什么时候到站？", "有过配送经验吗？",
)
NAMES = tuple(CHOICES)
LIFETIME = timedelta(minutes=30)
DIST = Path(__file__).resolve().parent.parent / "dist"
CN = timezone(timedelta(hours=8))
POLICY = {
    "title": "到站准备清单", "version": "舟屿示例指引 v1.0 · 第 2 节",
    "answer": "请带好预约凭证，按预约时段到站。其他材料请提前向人工确认。",
    "disclaimer": "虚构示例，仅供演示。实际要求以站点人工确认为准。",
}
# A deliberately narrow stop signal. A policy question or a negation must not
# silently destroy a session. Everything outside the fixture stays uncollected.
STOPS = re.compile(
    r"^(?:(?:我|本人)(?:今年|现在|还是|还|才|是|只有|年龄)?\s*)?"
    r"(?:未成年(?:人)?|(?:未满|不满|没满)\s*(?:18|十八)\s*(?:周?[岁歲])?"
    r"|(?:1[0-7]|[0-9]|十[一二三四五六七]?|[一二三四五六七八九])\s*周?[岁歲])[了。！!，,\s]*$"
)


class Schema(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Failure(Schema):
    code: str
    message: str


class Consent(Schema):
    source_channel: Channel
    consent: StrictBool
    consent_version: Literal["h5-v1"]
    consent_at: datetime

    @field_validator("consent_at", mode="before")
    @classmethod
    def require_iso(cls, value):
        if not isinstance(value, str) or not re.fullmatch(
            r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)", value
        ):
            raise ValueError("ISO 8601 with zone required")
        return value


class SessionStarted(Schema):
    session_id: UUID


class Message(Schema):
    text: str = Field(min_length=1, max_length=120)


class Edit(Schema):
    field: FieldName
    value: str = Field(min_length=1, max_length=20)


class Candidate(Schema):
    id: UUID
    name_token: str | None = None
    phone_token: str | None = None
    birth_ym: str | None = None
    area_text: str | None = None
    job_type: Literal["fulltime", "parttime", "undecided"] | None = None
    has_ebike: bool | None = None
    start_text: str | None = None
    experience_text: str | None = None
    health_cert: Literal["none", "holding", "processing", "unknown"] = "unknown"
    source_channel: Channel
    station_id: str | None = None
    status: Literal["new", "collecting", "complete", "booked", "interviewed",
                    "hired", "rejected", "handoff"] = "new"
    consent_version: Literal["h5-v1"]
    consent_at: datetime
    retention_until: datetime
    created_at: datetime
    updated_at: datetime


class Station(Schema):
    id: str
    name: str
    lat: float
    lng: float
    open_quota: int
    distance_m: int
    slots: list[str]
    address: str
    hotline: str


class Reservation(Schema):
    station_id: str
    slot_start: str


class Booking(Reservation):
    id: UUID
    candidate_id: UUID
    status: Literal["booked", "cancelled", "done", "no_show"]


class Progress(Schema):
    done: int
    total: int
    fields: list[FieldName]


class Policy(Schema):
    title: str
    version: str
    answer: str
    disclaimer: str


class Line(Schema):
    role: Literal["user", "ai"]
    text: str


class State(Schema):
    reply: str
    quick_replies: list[str]
    progress: Progress
    actions: list[Action]
    candidate: Candidate | None
    values: list[str]
    stations: list[Station]
    booking: Booking | None
    policy: Policy | None
    history: list[Line]


class PutValue(Schema):
    type: Literal["name", "phone"]
    value: str = Field(max_length=16)


class Token(Schema):
    token: str


class Reveal(Token):
    reason: Literal["synthetic-audit", "synthetic-export"]


class Plain(Schema):
    value: str


class Export(Schema):
    candidate: Candidate
    values: list[str]
    booking: Booking | None
    history: list[Line]
    events: list[EventType]


class Problem(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def now():
    return datetime.now(CN)


def stations(created: datetime):
    day = (created.astimezone(CN) + timedelta(days=1)).replace(minute=0, second=0, microsecond=0)
    return [
        Station(id="s1", name="泊风站", lat=0.008, lng=0.012, open_quota=3,
                distance_m=850, slots=[day.replace(hour=h).isoformat() for h in (10, 14, 16)],
                address="舟屿市蒲帆街道风铃路 8 号", hotline="虚拟号 · 400-XXXX-001"),
        Station(id="s2", name="云岸站", lat=0.013, lng=0.025, open_quota=2,
                distance_m=2100, slots=[day.replace(hour=h).isoformat() for h in (11, 15)],
                address="舟屿市镜湖街道月芽路 6 号",
                hotline="虚拟号 · 400-XXXX-002"),
        Station(id="s3", name="霁桥站", lat=0.029, lng=0.032, open_quota=0,
                distance_m=3700, slots=[], address="舟屿市青穗街道星舟路 3 号",
                hotline="虚拟号 · 400-XXXX-003"),
    ]


# In-process mocks only. No key or privileged channel is provisioned to the browser.
_SIGN = secrets.token_bytes(32)
_PRIVILEGE = secrets.token_urlsafe(32)
SESSIONS = {}


class Session:
    def __init__(self, data: Consent, instant: datetime):
        self.id = uuid4()
        self.candidate = Candidate(id=uuid4(), source_channel=data.source_channel,
                                   consent_version=data.consent_version, consent_at=data.consent_at,
                                   created_at=instant, updated_at=instant, retention_until=instant + LIFETIME)
        self.stations = stations(instant)
        self.values: list[str] = []
        self.vault: dict[str, str] = {}
        self.audit: list[tuple[datetime, str]] = []
        self.history: list[Line] = [Line(role="ai", text=QUESTIONS[0])]
        self.booking: Booking | None = None
        self.policy = None
        self.handoff = False
        self.outbox: list[bytes] = []
        self.received: dict[str, str] = {}
        self.emit("candidate.created")

    def receive(self, raw: bytes, signature: str):
        expected = hmac.new(_SIGN, raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            return False
        payload = json.loads(raw)
        if payload["candidate_id"] != str(self.candidate.id) or payload["id"] in self.received:
            return False
        self.received[payload["id"]] = payload["type"]
        return True

    def emit(self, event: EventType):
        raw = json.dumps({"id": str(uuid4()), "type": event, "candidate_id": str(self.candidate.id),
                          "at": now().isoformat()}, separators=(",", ":")).encode()
        self.outbox.append(raw)
        self.receive(raw, hmac.new(_SIGN, raw, hashlib.sha256).hexdigest())

    def put(self, value: str):
        for existing, old in self.vault.items():
            if old == value:
                return existing
        token = "syn_" + secrets.token_urlsafe(20)
        self.vault[token] = value
        return token

    def state(self):
        n = len(self.values)
        choices, actions = [], []
        if n < len(NAMES):
            choices = list(CHOICES[NAMES[n]])
        elif self.booking and self.booking.status == "booked":
            actions.append("booking_confirmed")
        else:
            actions.append("show_stations")
        if self.handoff:
            actions.append("handoff")
        return State(reply=self.history[-1].text, quick_replies=choices,
                     progress=Progress(done=n, total=len(NAMES), fields=list(NAMES[:n])),
                     actions=actions, candidate=self.candidate, values=self.values,
                     stations=self.stations if n == len(NAMES) else [], booking=self.booking,
                     policy=self.policy, history=self.history)

    def answer(self, reply: str, utterance: str | None = None):
        if utterance:
            self.history.append(Line(role="user", text=utterance))
        self.history.append(Line(role="ai", text=reply))
        self.history = self.history[-14:]
        self.candidate.updated_at = now()
        return self.state()

    def change(self, key: FieldName, value: str):
        if value not in CHOICES[key]:
            raise Problem(422, "SAMPLE_ONLY", "仅支持本页列出的虚构示例，请选择快捷选项。")
        pos = NAMES.index(key)
        if key == "name_token":
            if self.candidate.name_token:
                self.vault.pop(self.candidate.name_token, None)
            mapped = self.put(value)
        elif key == "job_type":
            mapped = dict(zip(CHOICES[key], ("fulltime", "parttime", "undecided")))[value]
        elif key == "has_ebike":
            mapped = {"有": True, "没有": False, "不确定": None}[value]
        else:
            mapped = value
        setattr(self.candidate, key, mapped)
        self.policy = None
        self.handoff = False
        self.values[pos:pos + 1] = [value]
        self.emit("candidate.updated")


def prune():
    instant = now()
    for key, session in list(SESSIONS.items()):
        if session.candidate.retention_until <= instant:
            del SESSIONS[key]


async def sweeper():
    while True:
        await asyncio.sleep(5)
        prune()


@asynccontextmanager
async def life(_):
    task = asyncio.create_task(sweeper())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        SESSIONS.clear()


BASE = "/api/v1"
app = FastAPI(title="舟屿 · 合成 H5 接口", version="1.0.0", lifespan=life,
              openapi_url=BASE + "/openapi.json", docs_url=None, redoc_url=None,
              redirect_slashes=False, responses={i: {"model": Failure} for i in (400, 401, 403, 404, 409, 413, 415, 422, 429, 500)})
HEADERS = {
    "Cache-Control": "no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                               "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; "
                               "base-uri 'none'; form-action 'none'; object-src 'none'",
}


def error(status: int, code: str, message: str):
    return JSONResponse({"code": code, "message": message}, status_code=status, headers=HEADERS)


@app.middleware("http")
async def guard(req: Request, call_next):
    if req.method in ("POST", "PATCH"):
        if req.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
            return error(415, "JSON_ONLY", "请使用 JSON。")
        size = req.headers.get("content-length", "")
        if not size.isdecimal() or len(size) > 5 or int(size) > 4096:
            return error(413, "SIZE", "请使用小于 4 KiB 的请求。")
    response = await call_next(req)
    response.headers.update(HEADERS)
    return response


@app.exception_handler(Problem)
async def problem(_, exc):
    return error(exc.status, exc.code, exc.message)


@app.exception_handler(RequestValidationError)
async def invalid(_, exc):
    return error(422, "INVALID", "请核对输入字段、示例选项和时间。")


@app.exception_handler(HTTPError)
async def not_found(_, exc):
    return error(exc.status_code, "ENDPOINT", "请求地址或方法无效。")


@app.exception_handler(Exception)
async def unexpected(_, exc):
    return error(500, "UNAVAILABLE", "演示服务暂不可用。")


def accepts_gzip(header: str) -> bool:
    """Identity is the fallback. An explicit gzip;q=0 overrides a wildcard."""
    wildcard = False
    for entry in header.lower().split(","):
        coding, *params = (v.strip() for v in entry.split(";"))
        if coding not in {"gzip", "*"}:
            continue
        weight = next((p[2:].strip() for p in params if p.startswith("q=")), "1")
        enabled = bool(re.fullmatch(r"(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)", weight)) and float(weight) > 0
        if coding == "gzip":
            return enabled
        wildcard = enabled
    return wildcard


def asset(name, request=None):
    path = DIST / name
    if not path.is_file() or path.is_symlink():
        return error(404, "BUILD_REQUIRED", "请先构建 H5。")
    if request is None:
        return FileResponse(path)
    headers = {"Vary": "Accept-Encoding"}
    body = path.read_bytes()
    if accepts_gzip(request.headers.get("accept-encoding", "")):
        headers["Content-Encoding"] = "gzip"
        body = gzip.compress(body, compresslevel=6, mtime=0)
    media = {"bundle.js": "text/javascript", "app.css": "text/css"}[name]
    return Response(body, headers=headers, media_type=media)


@app.get("/", include_in_schema=False)
async def index():
    return asset("index.html")


@app.get("/bundle.js", include_in_schema=False)
async def bundle(request: Request):
    return asset("bundle.js", request)


@app.get("/app.css", include_in_schema=False)
async def style(request: Request):
    return asset("app.css", request)


@app.get(BASE + "/health")
async def health():
    return {"status": "ok"}


token_header = APIKeyHeader(name="X-Session-Token", auto_error=False)


async def session_key(key: Annotated[str | None, Security(token_header)]):
    prune()
    if key not in SESSIONS:
        raise Problem(401, "SESSION_EXPIRED", "会话无效或已过期，请重新阅读并确认授权。")
    return key


Key = Annotated[str, Depends(session_key)]


@app.post(BASE + "/agent/sessions", responses={
    200: {"headers": {"X-Session-Token": {"schema": {"type": "string"}}}}
})
async def begin(data: Consent, response: Response) -> SessionStarted:
    instant = now()
    if not data.consent:
        raise Problem(403, "CONSENT_REQUIRED", "需要明确同意后才可开始。")
    if abs(data.consent_at - instant) > timedelta(minutes=5):
        raise Problem(422, "CONSENT_TIME", "授权时间超过可接受范围，请重新确认。")
    prune()
    if len(SESSIONS) >= 256:
        raise Problem(429, "BUSY", "演示会话已满，请稍后重试。")
    key = secrets.token_urlsafe(32)
    s = SESSIONS[key] = Session(data, instant)
    response.headers["X-Session-Token"] = key
    return SessionStarted(session_id=s.id)


@app.get(BASE + "/me")
async def read(key: Key) -> State:
    return SESSIONS[key].state()


@app.delete(BASE + "/me")
async def remove(key: Key):
    del SESSIONS[key]
    return {"code": "DELETED", "message": "资料、预约、事件和本地模拟会话已删除。"}


@app.get(BASE + "/me/export")
async def export(key: Key, response: Response) -> Export:
    s = SESSIONS[key]
    response.headers["Content-Disposition"] = 'attachment; filename="sample-copy.json"'
    return Export(candidate=s.candidate.model_copy(update={"name_token": None, "phone_token": None}),
                  values=s.values, booking=s.booking, history=s.history, events=list(s.received.values()))


def minor(key: str):
    del SESSIONS[key]
    return State(reply="已停止收集并删除本次会话，请联系人工咨询。", quick_replies=[],
                 progress=Progress(done=0, total=len(NAMES), fields=[]), actions=["end_minor"],
                 candidate=None, values=[], stations=[], booking=None, policy=None, history=[])


@app.patch(BASE + "/me")
async def amend(data: Edit, key: Key) -> State:
    s = SESSIONS[key]
    if STOPS.fullmatch(data.value.strip()):
        return minor(key)
    if NAMES.index(data.field) >= len(s.values):
        raise Problem(409, "UNSET", "当前只能更正已填写的资料。")
    s.change(data.field, data.value)
    return s.answer("已更正示例资料。")


@app.post(BASE + "/agent/sessions/{id}/messages")
async def speak(id: UUID, data: Message, key: Key) -> State:
    s = SESSIONS[key]
    if s.id != id:
        raise Problem(403, "SESSION_MISMATCH", "请使用当前会话。")
    text = data.text.strip()
    if STOPS.fullmatch(text):
        return minor(key)
    if text == "到站带什么":
        s.policy = Policy(**POLICY)
        return s.answer("请查看到站准备清单。", text)
    if text == "转人工":
        s.handoff = True
        s.policy = None
        s.emit("handoff.requested")
        return s.answer("已记录模拟转人工请求，你仍可继续演示。", text)
    if len(s.values) == len(NAMES):
        raise Problem(409, "COMPLETE", "资料已填完，可到个人页面更正。")
    s.change(NAMES[len(s.values)], text)
    if len(s.values) == len(NAMES):
        s.candidate.status = "complete"
        s.emit("candidate.completed")
        return s.answer("七项资料已填好，请选择方便的站点和时段。", text)
    s.candidate.status = "collecting"
    return s.answer(QUESTIONS[len(s.values)], text)


@app.post(BASE + "/bookings")
async def reserve(data: Reservation, key: Key) -> State:
    s = SESSIONS[key]
    if len(s.values) != len(NAMES):
        raise Problem(409, "INCOMPLETE", "请先填写七项资料。")
    station = next((item for item in s.stations if item.id == data.station_id), None)
    if not station:
        raise Problem(404, "UNKNOWN_STATION", "示例站点不存在。")
    if station.open_quota < 1 or data.slot_start not in station.slots:
        raise Problem(409, "SLOT_UNAVAILABLE", "此时段不可用，原预约不受影响。")
    old = s.booking
    if old and old.status == "booked" and (old.station_id, old.slot_start) == (station.id, data.slot_start):
        return s.state()
    new = Booking(id=uuid4(), candidate_id=s.candidate.id, status="booked", **data.model_dump())
    # No await between the validation and the swap in this single-worker local mock.
    if old and old.status == "booked":
        s.emit("booking.cancelled")
    s.booking = new
    s.candidate.station_id, s.candidate.status = station.id, "booked"
    s.emit("booking.created")
    s.handoff, s.policy = False, None
    return s.answer("已保存模拟预约，具体安排请以人工确认为准。")


@app.delete(BASE + "/bookings")
async def cancel(key: Key) -> State:
    s = SESSIONS[key]
    if not s.booking:
        raise Problem(409, "NO_BOOKING", "当前没有预约。")
    if s.booking.status == "cancelled":
        return s.state()
    s.booking.status = "cancelled"
    s.candidate.station_id, s.candidate.status = None, "complete"
    s.emit("booking.cancelled")
    return s.answer("已取消模拟预约，可选择其他时段。")


@app.post(BASE + "/vault/tokenize")
async def tokenize(data: PutValue, key: Key) -> Token:
    choices = CHOICES["name_token"] if data.type == "name" else ("虚拟号-01", "虚拟号-02")
    if data.value not in choices:
        raise Problem(422, "SAMPLE_ONLY", "仅支持虚构样本。")
    return Token(token=SESSIONS[key].put(data.value))


@app.post(BASE + "/vault/detokenize")
async def detokenize(data: Reveal, key: Key, x_mock_privilege: Annotated[str | None, Header()] = None) -> Plain:
    s = SESSIONS[key]
    if not x_mock_privilege or not hmac.compare_digest(x_mock_privilege.encode(), _PRIVILEGE.encode()):
        s.audit.append((now(), "denied"))
        raise Problem(403, "FORBIDDEN", "此操作仅限进程内授权验收。")
    if data.token not in s.vault:
        s.audit.append((now(), "missing"))
        raise Problem(404, "TOKEN_MISSING", "当前会话无此示例。")
    s.audit.append((now(), data.reason))
    return Plain(value=s.vault[data.token])

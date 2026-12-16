"""FastAPI backend for the Smart Study application."""

import hashlib
import hmac
import os
import secrets
import smtplib
import ssl
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Optional

import jwt
from bson import ObjectId
from bson.errors import InvalidId
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field, field_validator
from pymongo import MongoClient

load_dotenv()


def clean_text(value: str) -> str:
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValueError("Field cannot be blank")
    return cleaned


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        return clean_text(value)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=32, max_length=256)
    password: str = Field(min_length=8, max_length=128)


class SessionCreate(BaseModel):
    subject: str = Field(min_length=1, max_length=80)
    topic: str = Field(min_length=1, max_length=120)
    time: str = Field(min_length=1, max_length=20)
    duration: str = Field(default="60 minutes", min_length=1, max_length=40)

    @field_validator("subject", "topic")
    @classmethod
    def clean_session_text(cls, value: str) -> str:
        return clean_text(value)


class SessionUpdate(BaseModel):
    subject: Optional[str] = Field(default=None, min_length=1, max_length=80)
    topic: Optional[str] = Field(default=None, min_length=1, max_length=120)
    time: Optional[str] = Field(default=None, min_length=1, max_length=20)
    duration: Optional[str] = Field(default=None, min_length=1, max_length=40)


class SubjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    detail: str = Field(default="", max_length=160)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        return clean_text(value)


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    subject: str = Field(default="", max_length=80)
    completed: bool = False
    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        return clean_text(value)


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    subject: Optional[str] = Field(default=None, max_length=80)
    completed: Optional[bool] = None


class FlashcardCreate(BaseModel):
    subject: str = Field(min_length=1, max_length=80)
    question: str = Field(min_length=1, max_length=300)
    answer: str = Field(min_length=1, max_length=300)
    @field_validator("subject", "question", "answer")
    @classmethod
    def clean_flashcard_text(cls, value: str) -> str:
        return clean_text(value)


app = FastAPI(title="Smart Study API", version="1.0")
origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://127.0.0.1:4173,http://localhost:4173,http://127.0.0.1:8000").split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; connect-src 'self'; object-src 'none'; "
        "base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    )
    if request.url.scheme == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if "reset_token" in request.query_params:
        response.headers["Cache-Control"] = "no-store"
    return response


jwt_secret = os.getenv("JWT_SECRET", "").strip()
if len(jwt_secret.encode("utf-8")) < 32 or jwt_secret.lower() in {
    "replace-with-a-long-random-secret",
    "development-secret-change-before-production",
}:
    raise RuntimeError(
        "JWT_SECRET must be configured with a unique random value of at least 32 bytes."
    )
memory_users: dict[str, dict] = {}
memory_records: dict[str, dict[str, dict]] = {
    "sessions": {},
    "subjects": {},
    "tasks": {},
    "flashcards": {},
}

mongo_uri = os.getenv("MONGO_URI", "mongodb://localhost:27017")
mongo_client = None
database = None
collections = {}
require_mongo = os.getenv("REQUIRE_MONGO", "").strip().lower() in {"1", "true", "yes"}
try:
    mongo_client = MongoClient(mongo_uri, serverSelectionTimeoutMS=1500)
    mongo_client.admin.command("ping")
    database = mongo_client["smart_study"]
    collections = {
        "users": database["users"],
        "sessions": database["study_sessions"],
        "subjects": database["subjects"],
        "tasks": database["tasks"],
        "flashcards": database["flashcards"],
    }
except Exception as error:
    mongo_client = None
    if require_mongo:
        raise RuntimeError(
            "MongoDB is required but could not be reached. Check MONGO_URI and network access."
        ) from error


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 120_000).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, digest = stored.split("$", 1)
        candidate = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 120_000).hex()
        return hmac.compare_digest(candidate, digest)
    except (AttributeError, ValueError):
        return False


def send_password_reset_email(email: str, token: str) -> None:
    smtp_host = os.getenv("SMTP_HOST")
    smtp_username = os.getenv("SMTP_USERNAME")
    smtp_password = os.getenv("SMTP_PASSWORD")
    from_email = os.getenv("SMTP_FROM_EMAIL", smtp_username or "")
    frontend_url = os.getenv("FRONTEND_URL", "http://127.0.0.1:8000").rstrip("/")
    if not smtp_host or not smtp_username or not smtp_password or not from_email:
        raise HTTPException(
            status_code=503,
            detail="Password reset email is not configured. Set SMTP settings in backend/.env.",
        )

    message = EmailMessage()
    message["Subject"] = "Reset your Smart Study password"
    message["From"] = from_email
    message["To"] = email
    reset_link = f"{frontend_url}/?reset_token={token}"
    message.set_content(
        "We received a request to reset your Smart Study password.\n\n"
        f"Open the secure password form using this one-time link (expires in 30 minutes):\n{reset_link}\n\n"
        "If you did not request this, you can ignore this email."
    )
    message.add_alternative(
        "<p>We received a request to reset your Smart Study password.</p>"
        f'<p><a href="{reset_link}" style="display:inline-block;padding:12px 20px;'
        'border-radius:8px;background:#5d66bd;color:#ffffff;text-decoration:none;'
        'font-family:Arial,sans-serif;font-weight:bold;">Change password</a></p>'
        "<p>This one-time link expires in 30 minutes. If you did not request this, ignore this email.</p>",
        subtype="html",
    )

    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    tls_context = ssl.create_default_context()
    try:
        if smtp_port == 465:
            with smtplib.SMTP_SSL(
                smtp_host,
                smtp_port,
                timeout=15,
                context=tls_context,
            ) as server:
                server.login(smtp_username, smtp_password)
                server.send_message(message)
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
                server.starttls(context=tls_context)
                server.login(smtp_username, smtp_password)
                server.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        raise HTTPException(status_code=503, detail="Unable to send the password reset email right now.") from error


def make_token(user_id: str, token_version: int = 0) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "ver": token_version,
        "iat": int(now.timestamp()),
        "exp": now + timedelta(days=7),
    }
    return jwt.encode(payload, jwt_secret, algorithm="HS256")


def current_user(authorization: Optional[str] = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization.removeprefix("Bearer ").strip()
    try:
        payload = jwt.decode(token, jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    user_id = payload["sub"]
    if "users" in collections:
        document = collections["users"].find_one({"_id": ObjectId(user_id)})
    else:
        document = memory_users.get(user_id)
    if document is None:
        raise HTTPException(status_code=401, detail="User not found")
    if payload.get("ver", 0) != document.get("token_version", 0):
        raise HTTPException(status_code=401, detail="Password changed. Please sign in again.")
    document["_id"] = str(document["_id"]) if "_id" in document else user_id
    return document


def public_document(document: dict) -> dict:
    result = dict(document)
    if "_id" in result:
        result["id"] = str(result.pop("_id"))
    for key in ("password_hash", "created_at", "updated_at", "user_id"):
        result.pop(key, None)
    return result


def record_collection(name: str):
    return collections.get(name)


def object_id(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(status_code=404, detail="Record not found")


def find_record(name: str, record_id: str, user_id: str) -> dict:
    collection = record_collection(name)
    if collection is not None:
        document = collection.find_one({"_id": object_id(record_id), "user_id": user_id})
    else:
        document = memory_records[name].get(record_id)
        if document and document.get("user_id") != user_id:
            document = None
    if document is None:
        raise HTTPException(status_code=404, detail="Record not found")
    return document


@app.get("/api/health")
def health():
    return {"status": "ok", "database": "connected" if database is not None else "demo"}


@app.get("/robots.txt", include_in_schema=False)
def robots_txt(request: Request):
    site_url = os.getenv("PUBLIC_SITE_URL", str(request.base_url).rstrip("/")).rstrip("/")
    return PlainTextResponse(
        f"User-agent: *\nAllow: /\nSitemap: {site_url}/sitemap.xml\n",
        media_type="text/plain",
    )


@app.get("/sitemap.xml", include_in_schema=False)
def sitemap_xml(request: Request):
    site_url = os.getenv("PUBLIC_SITE_URL", str(request.base_url).rstrip("/")).rstrip("/")
    document = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        f"<url><loc>{site_url}/</loc></url>"
        "</urlset>"
    )
    return Response(content=document, media_type="application/xml")


@app.post("/api/auth/register", status_code=201)
def register(payload: RegisterRequest):
    email = str(payload.email).lower()
    if "users" in collections:
        if collections["users"].find_one({"email": email}):
            raise HTTPException(status_code=409, detail="An account already exists for this email")
        document = {
            "name": payload.name,
            "email": email,
            "password_hash": hash_password(payload.password),
            "token_version": 0,
            "created_at": datetime.now(timezone.utc),
        }
        result = collections["users"].insert_one(document)
        user_id = str(result.inserted_id)
    else:
        if email in [u["email"] for u in memory_users.values()]:
            raise HTTPException(status_code=409, detail="An account already exists for this email")
        user_id = str(ObjectId())
        document = {
            "name": payload.name,
            "email": email,
            "password_hash": hash_password(payload.password),
            "token_version": 0,
        }
        memory_users[user_id] = document
    return {
        "token": make_token(user_id, document.get("token_version", 0)),
        "user": {"id": user_id, "name": payload.name, "email": email},
    }


@app.post("/api/auth/login")
def login(payload: LoginRequest):
    email = str(payload.email).lower()
    if "users" in collections:
        document = collections["users"].find_one({"email": email})
        user_id = str(document["_id"]) if document else None
    else:
        match = next((key for key, value in memory_users.items() if value["email"] == email), None)
        document = memory_users.get(match) if match else None
        user_id = match
    if document is None or not verify_password(payload.password, document["password_hash"]):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    return {
        "token": make_token(user_id, document.get("token_version", 0)),
        "user": {"id": user_id, "name": document["name"], "email": email},
    }


@app.post("/api/auth/logout")
def logout():
    return {"status": "logged_out"}


@app.post("/api/auth/forgot-password")
def forgot_password(payload: ForgotPasswordRequest):
    email = str(payload.email).lower()
    if not all(
        (
            os.getenv("SMTP_HOST"),
            os.getenv("SMTP_USERNAME"),
            os.getenv("SMTP_PASSWORD"),
            os.getenv("SMTP_FROM_EMAIL", os.getenv("SMTP_USERNAME")),
        )
    ):
        raise HTTPException(
            status_code=503,
            detail="Password reset email is not configured. Set SMTP settings in backend/.env.",
        )
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    expiry = datetime.now(timezone.utc) + timedelta(minutes=30)

    if "users" in collections:
        user = collections["users"].find_one({"email": email})
        if user is not None:
            collections["users"].update_one(
                {"_id": user["_id"]},
                {"$set": {"password_reset_token_hash": token_hash, "password_reset_expires_at": expiry}},
            )
    else:
        user = next((value for value in memory_users.values() if value["email"] == email), None)
        if user is not None:
            user["password_reset_token_hash"] = token_hash
            user["password_reset_expires_at"] = expiry

    if user is not None:
        try:
            send_password_reset_email(email, raw_token)
        except HTTPException:
            if "users" in collections:
                collections["users"].update_one(
                    {"_id": user["_id"]},
                    {"$unset": {"password_reset_token_hash": "", "password_reset_expires_at": ""}},
                )
            else:
                user.pop("password_reset_token_hash", None)
                user.pop("password_reset_expires_at", None)
            raise
    return {"message": "If an account exists for that email, password reset instructions have been sent."}


@app.post("/api/auth/reset-password")
def reset_password(payload: ResetPasswordRequest):
    token_hash = hashlib.sha256(payload.token.encode()).hexdigest()
    now = datetime.now(timezone.utc)
    if "users" in collections:
        user = collections["users"].find_one({
            "password_reset_token_hash": token_hash,
            "password_reset_expires_at": {"$gt": now},
        })
        if user is None:
            raise HTTPException(status_code=400, detail="This reset link is invalid or has expired.")
        result = collections["users"].update_one(
            {
                "_id": user["_id"],
                "password_reset_token_hash": token_hash,
                "password_reset_expires_at": {"$gt": now},
            },
            {
                "$set": {
                    "password_hash": hash_password(payload.password),
                    "token_version": user.get("token_version", 0) + 1,
                    "password_changed_at": now,
                },
                "$unset": {"password_reset_token_hash": "", "password_reset_expires_at": ""},
            },
        )
        if result.modified_count != 1:
            raise HTTPException(status_code=400, detail="This reset link is invalid or has expired.")
    else:
        user = next(
            (
                item for item in memory_users.values()
                if item.get("password_reset_token_hash") == token_hash
                and item.get("password_reset_expires_at", now) > now
            ),
            None,
        )
        if user is None:
            raise HTTPException(status_code=400, detail="This reset link is invalid or has expired.")
        user["password_hash"] = hash_password(payload.password)
        user["token_version"] = user.get("token_version", 0) + 1
        user["password_changed_at"] = now
        user.pop("password_reset_token_hash", None)
        user.pop("password_reset_expires_at", None)
    return {"message": "Password updated. You can now sign in with your new password."}


@app.get("/api/auth/me")
def me(user=Depends(current_user)):
    return {"id": user["_id"], "name": user["name"], "email": user["email"]}


def create_owned(name: str, payload: dict, user_id: str):
    document = dict(payload)
    document.update({
        "user_id": user_id,
        "created_at": datetime.now(timezone.utc),
        "updated_at": datetime.now(timezone.utc),
    })
    collection = record_collection(name)
    if collection is not None:
        result = collection.insert_one(document)
        document["_id"] = result.inserted_id
    else:
        record_id = str(ObjectId())
        document["_id"] = ObjectId(record_id)
        memory_records[name][record_id] = document
    return public_document(document)


@app.get("/api/sessions")
def list_sessions(user=Depends(current_user)):
    collection = record_collection("sessions")
    if collection is not None:
        documents = collection.find({"user_id": user["_id"]}).sort("created_at", -1).limit(50)
    else:
        documents = [d for d in memory_records["sessions"].values() if d["user_id"] == user["_id"]]
    return [public_document(d) for d in documents]


@app.post("/api/sessions", status_code=201)
def create_session(payload: SessionCreate, user=Depends(current_user)):
    return create_owned("sessions", payload.model_dump(), user["_id"])


@app.get("/api/sessions/{record_id}")
def get_session(record_id: str, user=Depends(current_user)):
    return public_document(find_record("sessions", record_id, user["_id"]))


@app.put("/api/sessions/{record_id}")
def update_session(record_id: str, payload: SessionUpdate, user=Depends(current_user)):
    document = find_record("sessions", record_id, user["_id"])
    updates = payload.model_dump(exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="At least one field must be provided")
    updates["updated_at"] = datetime.now(timezone.utc)
    collection = record_collection("sessions")
    if collection is not None:
        collection.update_one({"_id": document["_id"]}, {"$set": updates})
        document = collection.find_one({"_id": document["_id"]})
    else:
        document.update(updates)
    return public_document(document)


@app.delete("/api/sessions/{record_id}", status_code=204)
def delete_session(record_id: str, user=Depends(current_user)):
    document = find_record("sessions", record_id, user["_id"])
    collection = record_collection("sessions")
    if collection is not None:
        collection.delete_one({"_id": document["_id"]})
    else:
        memory_records["sessions"].pop(record_id, None)
    return None


# Subjects, tasks, and flashcards share the same owned-record pattern.
@app.get("/api/subjects")
def list_subjects(user=Depends(current_user)):
    return list_owned("subjects", user["_id"])


@app.post("/api/subjects", status_code=201)
def create_subject(payload: SubjectCreate, user=Depends(current_user)):
    return create_owned("subjects", payload.model_dump(), user["_id"])


@app.get("/api/tasks")
def list_tasks(user=Depends(current_user)):
    return list_owned("tasks", user["_id"])


@app.post("/api/tasks", status_code=201)
def create_task(payload: TaskCreate, user=Depends(current_user)):
    return create_owned("tasks", payload.model_dump(), user["_id"])


@app.put("/api/tasks/{record_id}")
def update_task(record_id: str, payload: TaskUpdate, user=Depends(current_user)):
    document = find_record("tasks", record_id, user["_id"])
    updates = payload.model_dump(exclude_none=True)
    updates["updated_at"] = datetime.now(timezone.utc)
    collection = record_collection("tasks")
    if collection is not None:
        collection.update_one({"_id": document["_id"]}, {"$set": updates})
        document = collection.find_one({"_id": document["_id"]})
    else:
        document.update(updates)
    return public_document(document)


@app.delete("/api/tasks/{record_id}", status_code=204)
def delete_task(record_id: str, user=Depends(current_user)):
    document = find_record("tasks", record_id, user["_id"])
    collection = record_collection("tasks")
    if collection is not None:
        collection.delete_one({"_id": document["_id"]})
    else:
        memory_records["tasks"].pop(record_id, None)
    return None


@app.get("/api/flashcards")
def list_flashcards(user=Depends(current_user)):
    return list_owned("flashcards", user["_id"])


@app.post("/api/flashcards", status_code=201)
def create_flashcard(payload: FlashcardCreate, user=Depends(current_user)):
    return create_owned("flashcards", payload.model_dump(), user["_id"])


def list_owned(name: str, user_id: str):
    collection = record_collection(name)
    if collection is not None:
        documents = collection.find({"user_id": user_id}).sort("created_at", -1).limit(100)
    else:
        documents = [d for d in memory_records[name].values() if d["user_id"] == user_id]
    return [public_document(d) for d in documents]


frontend_directory = Path(__file__).resolve().parent.parent / "frontend"
app.mount("/", StaticFiles(directory=frontend_directory, html=True), name="frontend")

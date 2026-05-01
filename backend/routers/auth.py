"""Google Sign-In + session JWT issuance.

Flow
----
1. Frontend uses ``@react-oauth/google``'s ``<GoogleLogin />`` to obtain a
   short-lived **Google ID token** in the browser.
2. Frontend POSTs that token to ``/auth/google`` (this router).
3. Server verifies the ID token's signature, expiry, and audience against the
   configured ``GOOGLE_CLIENT_ID`` using the official ``google-auth`` library.
4. Server upserts the user (by email) and issues its **own** session JWT,
   signed with ``JWT_SECRET``. The frontend stores that JWT in localStorage
   and may send it back as a Bearer token on subsequent requests.

The Google client secret is intentionally **not** used here -- it's only
required for server-side authorization-code exchange flows.
"""

from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from typing import Optional

import requests as http_requests
from fastapi import APIRouter, Depends, Header, HTTPException, status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from jose import JWTError, jwt
from pydantic import BaseModel, EmailStr, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from database import get_db
from models import User


GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"


router = APIRouter(prefix="/auth", tags=["auth"])


# --- Configuration -----------------------------------------------------------

GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
JWT_SECRET = os.getenv("JWT_SECRET", "")
JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
JWT_EXPIRES_MINUTES = int(os.getenv("JWT_EXPIRES_MINUTES", "10080"))  # 7 days


# --- Schemas -----------------------------------------------------------------

class GoogleLoginRequest(BaseModel):
    """Accepts either a Google ID token or an OAuth access token.

    - ``credential`` is what ``<GoogleLogin />`` (Google Identity Services /
      FedCM button) returns -- a signed JWT that we verify locally.
    - ``access_token`` is what ``useGoogleLogin({ flow: 'implicit' })`` returns
      -- an opaque token we exchange at Google's userinfo endpoint.

    Exactly one must be provided.
    """

    credential: Optional[str] = Field(default=None, description="Google ID token (JWT)")
    access_token: Optional[str] = Field(default=None, description="OAuth 2.0 access token")

    @model_validator(mode="after")
    def _exactly_one(self) -> "GoogleLoginRequest":
        if bool(self.credential) == bool(self.access_token):
            raise ValueError("Provide exactly one of 'credential' or 'access_token'")
        return self


class UserOut(BaseModel):
    id: int
    email: EmailStr
    name: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


# --- Helpers -----------------------------------------------------------------

def _create_session_jwt(user: User) -> tuple[str, int]:
    """Sign a session JWT for ``user`` and return ``(token, expires_in_seconds)``."""

    if not JWT_SECRET:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Server misconfiguration: JWT_SECRET is not set",
        )

    now = datetime.now(tz=timezone.utc)
    expires_at = now + timedelta(minutes=JWT_EXPIRES_MINUTES)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "name": user.name,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    token = jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
    return token, JWT_EXPIRES_MINUTES * 60


def _verify_google_id_token(credential: str) -> dict:
    """Verify a Google ID token and return its decoded claims."""

    if not GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Server misconfiguration: GOOGLE_CLIENT_ID is not set",
        )

    try:
        claims = google_id_token.verify_oauth2_token(
            credential,
            google_requests.Request(),
            audience=GOOGLE_CLIENT_ID,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid Google ID token: {exc}",
        ) from exc

    # Defense in depth -- verify_oauth2_token already checks these, but being
    # explicit makes the intent obvious.
    if claims.get("iss") not in {"accounts.google.com", "https://accounts.google.com"}:
        raise HTTPException(status_code=401, detail="Unexpected token issuer")
    if not claims.get("email"):
        raise HTTPException(status_code=401, detail="Token has no email claim")
    if claims.get("email_verified") is False:
        raise HTTPException(status_code=401, detail="Google account email is not verified")

    return claims


def _fetch_userinfo_with_access_token(access_token: str) -> dict:
    """Exchange a Google OAuth access token for the user's profile."""

    try:
        response = http_requests.get(
            GOOGLE_USERINFO_URL,
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=10,
        )
    except http_requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f"Could not reach Google: {exc}") from exc

    if response.status_code != 200:
        raise HTTPException(
            status_code=401,
            detail=f"Google rejected access token ({response.status_code}): {response.text[:200]}",
        )

    info = response.json()
    if not info.get("email"):
        raise HTTPException(status_code=401, detail="Google userinfo has no email")
    if info.get("email_verified") is False:
        raise HTTPException(status_code=401, detail="Google account email is not verified")
    return info


def _upsert_user(db: Session, *, email: str, name: str) -> User:
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(email=email, name=name)
        db.add(user)
        db.commit()
        db.refresh(user)
    elif name and user.name != name:
        # Keep the display name in sync with whatever Google returned.
        user.name = name
        db.commit()
        db.refresh(user)
    return user


# --- Routes ------------------------------------------------------------------

@router.post("/google", response_model=TokenResponse)
def google_login(payload: GoogleLoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    if payload.credential:
        info = _verify_google_id_token(payload.credential)
    else:
        info = _fetch_userinfo_with_access_token(payload.access_token)  # type: ignore[arg-type]

    email = info["email"]
    # ``name`` is optional; fall back to the email local part so we always
    # have something human-readable to show.
    name = info.get("name") or email.split("@", 1)[0]

    user = _upsert_user(db, email=email, name=name)
    token, expires_in = _create_session_jwt(user)

    return TokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=UserOut(id=user.id, email=user.email, name=user.name),
    )


# --- Reusable dependency for protected routes --------------------------------

def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    """FastAPI dependency that resolves the calling user from a Bearer JWT.

    Not yet attached to /items routes, but exported so they can opt in later.
    """

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")
    token = authorization.split(" ", 1)[1].strip()

    try:
        claims = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except JWTError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid session token: {exc}") from exc

    sub = claims.get("sub")
    if not sub:
        raise HTTPException(status_code=401, detail="Token has no subject")

    user = db.get(User, int(sub))
    if user is None:
        raise HTTPException(status_code=401, detail="User no longer exists")
    return user


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)) -> UserOut:
    """Return the user identified by the session JWT (handy for the frontend)."""

    return UserOut(id=current_user.id, email=current_user.email, name=current_user.name)

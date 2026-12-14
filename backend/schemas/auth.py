"""Pydantic schemas for Single-Admin authentication and lock settings."""

from __future__ import annotations

from pydantic import BaseModel, Field


class SecurityStatusOut(BaseModel):
    role: str = "admin"
    lock_enabled: bool
    password_configured: bool
    inactivity_timeout_minutes: int
    has_security_question: bool
    security_question: str | None = None
    updated_at: str | None = None


class AdminSetupIn(BaseModel):
    password: str = Field(..., min_length=4, max_length=128)
    security_question: str | None = Field(default=None, max_length=255)
    security_answer: str | None = Field(default=None, max_length=255)
    enable_lock: bool = True
    inactivity_timeout_minutes: int = 15


class AdminSetupOut(BaseModel):
    recovery_key: str
    token: str
    status: SecurityStatusOut


class AdminLoginIn(BaseModel):
    password: str = Field(..., min_length=1, max_length=128)


class AdminLoginOut(BaseModel):
    token: str
    status: SecurityStatusOut


class ChangePasswordIn(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=4, max_length=128)
    security_question: str | None = Field(default=None, max_length=255)
    security_answer: str | None = Field(default=None, max_length=255)


class RecoveryResetIn(BaseModel):
    recovery_key: str = Field(..., min_length=16, max_length=32)
    new_password: str = Field(..., min_length=4, max_length=128)


class SecurityAnswerResetIn(BaseModel):
    security_answer: str = Field(..., min_length=1, max_length=255)
    new_password: str = Field(..., min_length=4, max_length=128)


class LockPreferencesIn(BaseModel):
    lock_enabled: bool
    inactivity_timeout_minutes: int | None = None
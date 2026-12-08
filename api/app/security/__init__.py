"""Security utilities: password hashing, JWT/refresh tokens, auth cookies, and RBAC."""

from app.security.rate_limit import (
    RateLimitDecision,
    SlidingWindowRateLimiter,
    build_login_rate_limit_key,
)
from app.security.rbac import (
    VALID_ROLES,
    get_current_campus_id,
    get_current_session,
    get_current_user,
    require_auth,
    require_role,
)
from app.security.tokens import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    REFRESH_COOKIE_PATH,
    AccessTokenPayload,
    InvalidTokenError,
    clear_auth_cookies,
    create_access_token,
    decode_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    password_needs_rehash,
    set_auth_cookies,
    verify_password,
)

__all__ = [
    "ACCESS_COOKIE_NAME",
    "REFRESH_COOKIE_NAME",
    "REFRESH_COOKIE_PATH",
    "VALID_ROLES",
    "AccessTokenPayload",
    "InvalidTokenError",
    "RateLimitDecision",
    "SlidingWindowRateLimiter",
    "build_login_rate_limit_key",
    "clear_auth_cookies",
    "create_access_token",
    "decode_access_token",
    "generate_refresh_token",
    "get_current_campus_id",
    "get_current_session",
    "get_current_user",
    "hash_password",
    "hash_refresh_token",
    "password_needs_rehash",
    "require_auth",
    "require_role",
    "set_auth_cookies",
    "verify_password",
]

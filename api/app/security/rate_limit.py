"""Thread-safe in-memory sliding-window rate limiter for authentication endpoints."""

from __future__ import annotations

from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
import math
import threading
import time


@dataclass(frozen=True)
class RateLimitDecision:
    """Result of evaluating a sliding-window rate-limit check."""

    allowed: bool
    limit: int
    remaining: int
    retry_after: int


def build_login_rate_limit_key(ip: str | None, email: str) -> str:
    """Build a canonical login rate-limit key from client IP and normalized email."""
    normalized_ip = (ip or "unknown").strip() or "unknown"
    normalized_email = email.strip().lower()
    return f"{normalized_ip}|{normalized_email}"


class SlidingWindowRateLimiter:
    """Sliding-window rate limiter keyed by arbitrary string identifiers."""

    _PRUNE_THRESHOLD = 10_000

    def __init__(
        self,
        *,
        max_attempts: int,
        window_seconds: int,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if max_attempts <= 0:
            raise ValueError("max_attempts must be a positive integer.")
        if window_seconds <= 0:
            raise ValueError("window_seconds must be a positive integer.")

        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._clock = clock
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    def _evict_expired(self, bucket: deque[float], now: float) -> None:
        cutoff = now - self.window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

    def _prune_stale_keys(self, now: float) -> None:
        cutoff = now - self.window_seconds
        stale_keys = [
            key
            for key, bucket in self._buckets.items()
            if not bucket or bucket[-1] <= cutoff
        ]
        for key in stale_keys:
            self._buckets.pop(key, None)

    def check_and_record(self, key: str) -> RateLimitDecision:
        """Evaluate whether ``key`` is within its sliding-window limit and record if allowed."""
        now = self._clock()
        with self._lock:
            if len(self._buckets) >= self._PRUNE_THRESHOLD:
                self._prune_stale_keys(now)

            bucket = self._buckets.get(key)
            if bucket is None:
                bucket = deque()
                self._buckets[key] = bucket
            else:
                self._evict_expired(bucket, now)

            if len(bucket) >= self.max_attempts:
                earliest = bucket[0]
                seconds_until_reset = max(
                    1,
                    math.ceil(self.window_seconds - (now - earliest)),
                )
                return RateLimitDecision(
                    allowed=False,
                    limit=self.max_attempts,
                    remaining=0,
                    retry_after=seconds_until_reset,
                )

            bucket.append(now)
            remaining = max(0, self.max_attempts - len(bucket))
            return RateLimitDecision(
                allowed=True,
                limit=self.max_attempts,
                remaining=remaining,
                retry_after=0,
            )

    def reset(self, key: str) -> None:
        """Clear all recorded attempts for ``key``."""
        with self._lock:
            self._buckets.pop(key, None)

    def clear(self) -> None:
        """Clear all buckets across all keys."""
        with self._lock:
            self._buckets.clear()

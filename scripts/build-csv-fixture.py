#!/usr/bin/env python3
"""Build a password-free, read-only JSON snapshot from the exported CSV files."""

from __future__ import annotations

import argparse
import csv
import json
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any


def read_csv(input_dir: Path, filename: str, required: set[str]) -> list[dict[str, str]]:
    path = input_dir / filename
    if not path.is_file():
        raise SystemExit(f"Missing CSV export: {path}")
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        headers = set(reader.fieldnames or [])
        missing = required - headers
        if missing:
            raise SystemExit(f"{filename} is missing required columns: {', '.join(sorted(missing))}")
        return [row for row in reader if any((value or "").strip() for value in row.values())]


def text(value: Any, default: str = "") -> str:
    if value is None:
        return default
    return str(value).strip() or default


def integer(value: Any, default: int = 0) -> int:
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return default


def boolean(value: Any, default: bool = False) -> bool:
    if isinstance(value, bool):
        return value
    normalized = text(value).lower()
    if normalized in {"true", "t", "1", "yes", "y"}:
        return True
    if normalized in {"false", "f", "0", "no", "n"}:
        return False
    return default


def optional_text(value: Any) -> str | None:
    normalized = text(value)
    return normalized or None


def parse_timestamp(value: Any) -> datetime | None:
    normalized = text(value)
    if not normalized:
        return None
    try:
        parsed = datetime.fromisoformat(normalized.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is not None:
        return parsed.astimezone(timezone.utc).replace(tzinfo=None)
    return parsed


def format_stats(admins: list[dict[str, Any]], complaints: list[dict[str, Any]]) -> dict[str, Any]:
    now = datetime.now()
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week_start = (day_start - timedelta(days=day_start.weekday())).replace(hour=0)
    month_start = day_start.replace(day=1)
    thresholds = {"day": day_start, "week": week_start, "month": month_start}

    all_counts = Counter(item["processedBy"] for item in complaints)
    period_counts: dict[str, Counter[str]] = {period: Counter() for period in thresholds}
    for item in complaints:
        closed_at = parse_timestamp(item["closedAt"])
        if closed_at is None:
            continue
        for period, threshold in thresholds.items():
            if closed_at >= threshold:
                period_counts[period][item["processedBy"]] += 1

    def count_stats(username: str) -> dict[str, int]:
        return {
            "total": all_counts[username],
            "day": period_counts["day"][username],
            "week": period_counts["week"][username],
            "month": period_counts["month"][username],
        }

    result = [{**admin, "stats": count_stats(admin["username"])} for admin in admins]
    known_admins = {admin["username"] for admin in admins}
    handlers = [
        {"username": username, "stats": count_stats(username)}
        for username in all_counts
        if username not in known_admins
    ]
    handlers.sort(key=lambda item: item["stats"]["total"], reverse=True)
    result.sort(key=lambda item: (item["stats"]["total"], item["level"]), reverse=True)

    unassigned = {
        period: sum(handler["stats"][period] for handler in handlers)
        for period in ("total", "day", "week", "month")
    }
    unassigned["handlers"] = handlers
    return {"admins": result, "unassigned": unassigned}


def salary_snapshot(complaints: list[dict[str, Any]]) -> dict[str, Any]:
    now = datetime.now()
    monday = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    sunday = monday + timedelta(days=6, hours=23, minutes=59, seconds=59, microseconds=999000)
    counts: Counter[str] = Counter()
    for item in complaints:
        closed_at = parse_timestamp(item["closedAt"])
        if closed_at is not None and monday <= closed_at <= sunday:
            counts[item["processedBy"]] += 1
    data = [
        {
            "admin": username,
            "complaints": count,
            "base": count * 5,
            "bonuses": [],
            "bonusTotal": 0,
            "total": count * 5,
        }
        for username, count in counts.items()
    ]
    data.sort(key=lambda item: item["complaints"], reverse=True)
    return {
        "weekKey": monday.date().isoformat(),
        "monday": monday.isoformat(),
        "sunday": sunday.isoformat(),
        "data": data,
        "bonusDataAvailable": False,
    }


def build_fixture(input_dir: Path) -> dict[str, Any]:
    admin_rows = read_csv(input_dir, "admins.csv", {"id", "username", "level"})
    complaint_rows = read_csv(
        input_dir,
        "complaints.csv",
        {"id", "language", "server", "complaint_number", "reported_by", "reported_against", "processed_by", "submitted_at", "closed_at"},
    )
    warning_rows = read_csv(
        input_dir,
        "warnings.csv",
        {"id", "player_name", "reason", "issued_by", "created_at", "type"},
    )
    user_rows = read_csv(input_dir, "users.csv", {"id", "username", "role", "is_active", "created_at"})

    admins = [
        {
            "id": integer(row.get("id")),
            "username": text(row.get("username")),
            "level": integer(row.get("level"), 1),
            "photoUrl": optional_text(row.get("photo_url")),
            "onVacation": boolean(row.get("on_vacation")),
            "vacationStart": optional_text(row.get("vacation_start")),
            "vacationEnd": optional_text(row.get("vacation_end")),
            "instructionPassed": boolean(row.get("instruction_passed")),
            "createdAt": text(row.get("created_at")),
        }
        for row in admin_rows
    ]
    complaints = [
        {
            "id": integer(row.get("id")),
            "language": text(row.get("language"), "ru"),
            "server": text(row.get("server"), "19"),
            "complaintNumber": text(row.get("complaint_number")),
            "reportedBy": text(row.get("reported_by")),
            "reportedAgainst": text(row.get("reported_against")),
            "processedBy": text(row.get("processed_by")),
            "submittedAt": text(row.get("submitted_at")),
            "closedAt": text(row.get("closed_at")),
        }
        for row in complaint_rows
    ]
    warnings = [
        {
            "id": integer(row.get("id")),
            "type": text(row.get("type"), "player"),
            "playerName": text(row.get("player_name")),
            "reason": text(row.get("reason")),
            "complaintNumber": optional_text(row.get("complaint_number")),
            "issuedBy": text(row.get("issued_by")),
            "createdAt": text(row.get("created_at")),
        }
        for row in warning_rows
    ]
    # Only public account metadata is copied; the password column is never copied into the fixture or emitted.
    users = [
        {
            "id": integer(row.get("id")),
            "username": text(row.get("username")),
            "role": text(row.get("role"), "viewer"),
            "isActive": boolean(row.get("is_active"), True),
            "createdBy": optional_text(row.get("created_by")),
            "lastLogin": optional_text(row.get("last_login")),
            "createdAt": text(row.get("created_at")),
        }
        for row in user_rows
    ]

    warnings.sort(key=lambda item: item["createdAt"], reverse=True)
    stats = format_stats(admins, complaints)
    return {
        "admins": admins,
        "stats": stats,
        "complaints": sorted(complaints, key=lambda item: item["closedAt"], reverse=True),
        "warnings_player": [item for item in warnings if item["type"] == "player"],
        "warnings_admin": [item for item in warnings if item["type"] == "admin"],
        "users": users,
        "registrations_exported": False,
        "salary": salary_snapshot(complaints),
        "summary": {
            "admins": len(admins),
            "complaints": len(complaints),
            "warnings": len(warnings),
            "users": len(users),
            "unknownHandlers": len(stats["unassigned"]["handlers"]),
            "unassignedComplaints": stats["unassigned"]["total"],
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_dir", type=Path, help="Folder containing admins.csv, complaints.csv, warnings.csv, and users.csv")
    parser.add_argument("--output", type=Path, default=Path("local-data/csv-fixture.json"), help="Output JSON path (default: local-data/csv-fixture.json)")
    args = parser.parse_args()

    fixture = build_fixture(args.input_dir)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(fixture, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    summary = fixture["summary"]
    print(
        f"Created password-free CSV preview: {args.output} "
        f"({summary['admins']} admins, {summary['complaints']} complaints, "
        f"{summary['warnings']} warnings, {summary['users']} users)"
    )


if __name__ == "__main__":
    main()

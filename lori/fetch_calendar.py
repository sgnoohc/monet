#!/usr/bin/env python3
"""Read UF Outlook calendar events (read-only) via EWS + OAuth2 device code flow.

Same public client as fetch_mail.py, but asks for the Exchange (EWS) scope and keeps
its own token cache (~/.lori/calendar_tokens.json), so the mail login is untouched.

  fetch_calendar.py --login              one-time browser login (approve the EWS permission)
  fetch_calendar.py                      today's events
  fetch_calendar.py --date 2027-01-14 --days 7
  fetch_calendar.py --json               machine-readable (used by meeting_rec.py)
"""

import argparse
import datetime as dt
import json
import os
import sys
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

import msal
import requests

CLIENT_ID = "9e5f94bc-e8a4-4e73-b8be-63364c29d753"  # Thunderbird (public client)
AUTHORITY = "https://login.microsoftonline.com/organizations"
SCOPES = ["https://outlook.office365.com/EWS.AccessAsUser.All"]
EWS_URL = "https://outlook.office365.com/EWS/Exchange.asmx"

CACHE_DIR = os.path.expanduser("~/.lori")
CACHE_FILE = os.path.join(CACHE_DIR, "calendar_tokens.json")

NS = {"t": "http://schemas.microsoft.com/exchange/services/2006/types",
      "m": "http://schemas.microsoft.com/exchange/services/2006/messages"}
FIELDS = ["item:Subject", "calendar:Start", "calendar:End", "calendar:Location",
          "calendar:Organizer", "calendar:IsAllDayEvent", "calendar:IsRecurring",
          "calendar:IsCancelled", "calendar:MyResponseType", "calendar:LegacyFreeBusyStatus"]


def local_tz():
    path = os.path.realpath("/etc/localtime")
    return ZoneInfo(path.split("zoneinfo/")[-1]) if "zoneinfo/" in path else dt.datetime.now().astimezone().tzinfo


def get_token(login=False):
    cache = msal.SerializableTokenCache()
    if os.path.exists(CACHE_FILE):
        with open(CACHE_FILE) as f:
            cache.deserialize(f.read())
    app = msal.PublicClientApplication(CLIENT_ID, authority=AUTHORITY, token_cache=cache)
    result, accounts = None, app.get_accounts()
    if accounts and not login:
        result = app.acquire_token_silent(SCOPES, account=accounts[0])
    if not result or "access_token" not in result:
        if not login:
            sys.exit("No calendar login yet (or it expired): run fetch_calendar.py --login")
        flow = app.initiate_device_flow(scopes=SCOPES)
        if "user_code" not in flow:
            sys.exit(f"Error starting login: {flow.get('error_description', 'unknown error')}")
        print(flow["message"], file=sys.stderr, flush=True)
        result = app.acquire_token_by_device_flow(flow)
        if "access_token" not in result:
            sys.exit(f"Login failed: {result.get('error_description', result.get('error'))}")
    if cache.has_state_changed:
        os.makedirs(CACHE_DIR, exist_ok=True)
        with open(CACHE_FILE, "w") as f:
            f.write(cache.serialize())
        os.chmod(CACHE_FILE, 0o600)
    username = (app.get_accounts() or [{}])[0].get("username", "")
    return result["access_token"], username


def fetch_events(start, end):
    """Events overlapping [start, end) as a list of dicts with local-time datetimes."""
    token, username = get_token()
    iso = lambda x: x.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    props = "".join(f'<t:FieldURI FieldURI="{f}"/>' for f in FIELDS)
    body = f"""<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:t="{NS['t']}" xmlns:m="{NS['m']}">
 <soap:Header><t:RequestServerVersion Version="Exchange2013_SP1"/></soap:Header>
 <soap:Body><m:FindItem Traversal="Shallow">
  <m:ItemShape><t:BaseShape>IdOnly</t:BaseShape><t:AdditionalProperties>{props}</t:AdditionalProperties></m:ItemShape>
  <m:CalendarView StartDate="{iso(start)}" EndDate="{iso(end)}" MaxEntriesReturned="1000"/>
  <m:ParentFolderIds><t:DistinguishedFolderId Id="calendar"/></m:ParentFolderIds>
 </m:FindItem></soap:Body></soap:Envelope>"""
    r = requests.post(EWS_URL, data=body.encode(), timeout=30, headers={
        "Authorization": f"Bearer {token}", "Content-Type": "text/xml; charset=utf-8",
        "X-AnchorMailbox": username})
    r.raise_for_status()
    root = ET.fromstring(r.content)
    code = root.find(".//m:ResponseCode", NS)
    if code is not None and code.text != "NoError":
        sys.exit(f"EWS error: {code.text}")
    tz, events = local_tz(), []
    for it in root.iter(f"{{{NS['t']}}}CalendarItem"):
        def g(path):
            el = it.find(path, NS)
            return el.text if el is not None and el.text else ""
        t = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(tz)
        events.append({
            "subject": g("t:Subject"), "start": t(g("t:Start")), "end": t(g("t:End")),
            "location": g("t:Location"), "organizer": g("t:Organizer/t:Mailbox/t:Name"),
            "all_day": g("t:IsAllDayEvent") == "true", "recurring": g("t:IsRecurring") == "true",
            "cancelled": g("t:IsCancelled") == "true", "response": g("t:MyResponseType"),
            "show_as": g("t:LegacyFreeBusyStatus"),
        })
    # EWS also returns items that end exactly at the window start (e.g. yesterday's all-day events)
    events = [e for e in events if e["end"] > start and e["start"] < end]
    return sorted(events, key=lambda e: e["start"])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--login", action="store_true", help="one-time browser login")
    ap.add_argument("--date", help="YYYY-MM-DD (default: today)")
    ap.add_argument("--days", type=int, default=1)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    if a.login:
        get_token(login=True)
        print("Calendar login saved.", file=sys.stderr)
        return
    tz = local_tz()
    day = dt.date.fromisoformat(a.date) if a.date else dt.datetime.now(tz).date()
    start = dt.datetime.combine(day, dt.time(0), tz)
    events = fetch_events(start, start + dt.timedelta(days=a.days))
    if a.json:
        print(json.dumps(events, default=lambda x: x.isoformat(), indent=1))
        return
    for e in events:
        s, en = e["start"], e["end"]
        when = f"{s:%a %b %d}  all day    " if e["all_day"] else f"{s:%a %b %d}  {s:%H:%M}-{en:%H:%M}"
        flags = "".join(f" ({x})" for x, on in [("cancelled", e["cancelled"]), ("recurring", e["recurring"])] if on)
        print(f"{when}  {e['subject']}{flags}" + (f"  @ {e['location']}" if e["location"] else "")
              + (f"  [{e['organizer']}]" if e["organizer"] else ""))
    if not events:
        print("(no events)")


if __name__ == "__main__":
    main()

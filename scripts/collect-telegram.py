#!/usr/bin/env python3
"""Read-only collector for broker-research Telegram channels the account has joined.

Reads a bounded number of recent messages from a REVIEWED allow-list of channels,
keeps only the posts that mention our 5 companies, and — for broker-research PDFs
that mention them — extracts the PDF text with `pdftotext`. Writes an intermediate
public/data/telegram-raw.json that scripts/build-brokers.mjs turns into the
broker strip (text parsing + a Bedrock figures-extraction for PDFs).

Read-only and safe: receive_updates=False, no joins, no sends, no read receipts.
If TELEGRAM_CREDENTIALS is absent it prints "skipped" and leaves the prior file
(and thus the honest empty broker state) untouched — never crashes the pipeline.

Env (blank = default):
  TELEGRAM_CREDENTIALS   JSON {"api_id":N,"api_hash":"...","session":"..."} (StringSession)
  TELEGRAM_PER_CHANNEL   recent messages to scan per channel (default 500; deep backfill e.g. 3000)
  TELEGRAM_PDF_PER_RUN   max NEW PDFs to download+read per run (default 30)
  TELEGRAM_MAX_AGE_DAYS  stop scanning a channel past this age (default 120 — matches the broker
                         strip's rolling window, so older posts would be dropped anyway)

Cost guard: only posts whose caption/filename names one of our 5 companies are kept,
and only THOSE PDFs are downloaded. A PDF already read on an earlier run (listed in
brokers.json `pdfRead`) is never downloaded or sent to the model again.
"""
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path

OUT = Path(os.environ.get('TELEGRAM_OUT', 'public/data/telegram-raw.json'))
# The reviewed broker-research channels this collector may read — nothing else.
ALLOWED_CHANNELS = ['researchreportss', 'equityresearchreportsbymwiz', 'equity_reports']


def env_int(name, default):
    # A workflow_dispatch input left blank arrives as '' — treat that as the default.
    raw = (os.environ.get(name) or '').strip()
    try:
        return int(raw) if raw else default
    except ValueError:
        return default


PER_CHANNEL = env_int('TELEGRAM_PER_CHANNEL', 500)
PDF_PER_RUN = env_int('TELEGRAM_PDF_PER_RUN', 30)
MAX_AGE_DAYS = env_int('TELEGRAM_MAX_AGE_DAYS', 120)
PDF_MAX_BYTES = 8_000_000
BROKERS_PATH = Path(os.environ.get('BROKERS_JSON', 'public/data/brokers.json'))


def already_read_pdfs():
    """URLs of broker PDFs read on earlier runs (kept in brokers.json) — never re-read."""
    try:
        return set((json.loads(BROKERS_PATH.read_text()).get('pdfRead') or {}).keys())
    except Exception:
        return set()


# Our 5 companies — a post is kept only if it clearly mentions one of these.
WANTED = [
    ('ICICIBANK', re.compile(r'\bicici\s*bank\b|\bicicibank\b', re.I)),
    ('ENTERO', re.compile(r'\bentero\b', re.I)),
    ('SBFC', re.compile(r'\bsbfc\b', re.I)),
    ('E2E', re.compile(r'\be2e\b', re.I)),
    ('HDFCLIFE', re.compile(r'\bhdfc\s*life\b|\bhdfclife\b', re.I)),
]


def stamp(dt=None):
    dt = dt or datetime.now(timezone.utc)
    return dt.astimezone(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


def wanted_tickers(text):
    text = text or ''
    return [tk for tk, rx in WANTED if rx.search(text)]


def pdf_to_text(data: bytes) -> str:
    try:
        res = subprocess.run(['pdftotext', '-q', '-', '-'], input=data,
                             capture_output=True, timeout=60)
        return (res.stdout or b'').decode('utf-8', 'ignore')
    except Exception:
        return ''


def write_atomic(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(value, ensure_ascii=False) + '\n')
    tmp.replace(path)


async def run():
    raw = os.environ.get('TELEGRAM_CREDENTIALS', '').strip()
    if not raw:
        print('collect-telegram: TELEGRAM_CREDENTIALS absent — skipped (honest empty broker state kept).')
        return 0
    try:
        creds = json.loads(raw)
        from telethon import TelegramClient
        from telethon.sessions import StringSession
    except Exception as e:
        print(f'collect-telegram: cannot start ({type(e).__name__}) — skipped.')
        return 0

    client = TelegramClient(
        StringSession(creds['session']), int(creds['api_id']), creds['api_hash'],
        # A deep backfill pages through thousands of messages: ride out short flood
        # waits (<=60s) instead of aborting the whole channel.
        flood_sleep_threshold=60, request_retries=2, connection_retries=1,
        auto_reconnect=False, timeout=25, receive_updates=False,
    )
    posts = []
    pdf_budget = PDF_PER_RUN
    channels_read = []
    done_pdfs = already_read_pdfs()
    cutoff = datetime.now(timezone.utc) - timedelta(days=MAX_AGE_DAYS)
    skipped_known = 0
    print(f'collect-telegram: scanning up to {PER_CHANNEL} msgs/channel (<= {MAX_AGE_DAYS}d), '
          f'<= {PDF_PER_RUN} new PDFs, {len(done_pdfs)} PDFs already read')
    try:
        await client.connect()
        if not await client.is_user_authorized():
            print('collect-telegram: session not authorized — skipped.')
            return 0
        for channel in ALLOWED_CHANNELS:
            try:
                entity = await client.get_entity(channel)
            except Exception as e:
                print(f'  {channel}: cannot open ({type(e).__name__})')
                continue
            kept = scanned = 0
            try:
                async for m in client.iter_messages(entity, limit=PER_CHANNEL):
                    scanned += 1
                    if m.date and m.date < cutoff:
                        break  # newest-first: everything after this is older still
                    text = getattr(m, 'message', None) or ''
                    fobj = getattr(m, 'file', None)
                    fname = getattr(fobj, 'name', None) or ''
                    # COST GUARD: caption + filename must name one of our 5 companies,
                    # otherwise the post (and its PDF) is ignored — never downloaded.
                    tickers = wanted_tickers(f'{text} {fname}')
                    if not tickers:
                        continue
                    url = f'https://t.me/{channel}/{m.id}'
                    post = {
                        'channel': channel,
                        'id': m.id,
                        'date': stamp(m.date),
                        'url': url,
                        'text': text or None,
                        'pdfName': fname if fname.lower().endswith('.pdf') else None,
                        'pdfText': None,
                        'tickers': tickers,
                    }
                    if post['pdfName'] and url in done_pdfs:
                        skipped_known += 1  # read on an earlier run — its call is already kept
                    elif post['pdfName'] and pdf_budget > 0:
                        size = getattr(fobj, 'size', None)
                        if not size or size <= PDF_MAX_BYTES:
                            try:
                                buf = BytesIO()
                                await client.download_media(m, file=buf)
                                txt = pdf_to_text(buf.getvalue())
                                post['pdfText'] = (txt[:20000] or None)
                                pdf_budget -= 1
                            except Exception:
                                pass
                    posts.append(post)
                    kept += 1
            except Exception as e:
                # Keep what this channel already yielded; move on to the next one.
                print(f'  {channel}: stopped after {scanned} msgs ({type(e).__name__}) — partial kept')
            channels_read.append({'channel': channel, 'scanned': scanned, 'kept': kept})
            print(f'  {channel}: scanned {scanned}, {kept} posts mention our 5')
    except Exception as e:
        if not posts:
            print(f'collect-telegram: connection failed ({type(e).__name__}) — prior file kept.')
            return 0
        print(f'collect-telegram: connection dropped ({type(e).__name__}) — writing {len(posts)} posts gathered so far.')
    finally:
        try:
            await client.disconnect()
        except Exception:
            pass

    payload = {
        'generatedAt': stamp(),
        'source': 'Telegram (authenticated, read-only) — broker research channels',
        'channels': channels_read,
        'posts': sorted(posts, key=lambda p: p['date'], reverse=True),
    }
    write_atomic(OUT, payload)
    print(f'collect-telegram: wrote {len(posts)} relevant posts ({PDF_PER_RUN - pdf_budget} new PDFs read, '
          f'{skipped_known} already-read PDFs skipped) -> {OUT}')
    return 0


if __name__ == '__main__':
    import asyncio
    sys.exit(asyncio.run(run()))

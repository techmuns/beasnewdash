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

Env:
  TELEGRAM_CREDENTIALS   JSON {"api_id":N,"api_hash":"...","session":"..."} (StringSession)
  TELEGRAM_PER_CHANNEL   recent messages to scan per channel (default 120)
  TELEGRAM_PDF_PER_RUN   max PDFs to download+read per run (default 15)
"""
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

OUT = Path(os.environ.get('TELEGRAM_OUT', 'public/data/telegram-raw.json'))
# The reviewed broker-research channels this collector may read — nothing else.
ALLOWED_CHANNELS = ['researchreportss', 'equityresearchreportsbymwiz', 'equity_reports']
PER_CHANNEL = int(os.environ.get('TELEGRAM_PER_CHANNEL', '120'))
PDF_PER_RUN = int(os.environ.get('TELEGRAM_PDF_PER_RUN', '15'))
PDF_MAX_BYTES = 8_000_000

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
        flood_sleep_threshold=0, request_retries=1, connection_retries=1,
        auto_reconnect=False, timeout=25, receive_updates=False,
    )
    posts = []
    pdf_budget = PDF_PER_RUN
    channels_read = []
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
            kept = 0
            async for m in client.iter_messages(entity, limit=PER_CHANNEL):
                text = getattr(m, 'message', None) or ''
                fobj = getattr(m, 'file', None)
                fname = getattr(fobj, 'name', None) or ''
                caption_and_name = f'{text} {fname}'
                tickers = wanted_tickers(caption_and_name)
                if not tickers:
                    continue
                post = {
                    'channel': channel,
                    'id': m.id,
                    'date': stamp(m.date),
                    'url': f'https://t.me/{channel}/{m.id}',
                    'text': text or None,
                    'pdfName': fname if fname.lower().endswith('.pdf') else None,
                    'pdfText': None,
                    'tickers': tickers,
                }
                # Read a broker PDF's text once, within the per-run budget.
                if post['pdfName'] and pdf_budget > 0:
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
            channels_read.append({'channel': channel, 'kept': kept})
            print(f'  {channel}: {kept} posts mention our 5')
    except Exception as e:
        print(f'collect-telegram: connection failed ({type(e).__name__}) — prior file kept.')
        return 0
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
    print(f'collect-telegram: wrote {len(posts)} relevant posts ({PDF_PER_RUN - pdf_budget} PDFs read) -> {OUT}')
    return 0


if __name__ == '__main__':
    import asyncio
    sys.exit(asyncio.run(run()))

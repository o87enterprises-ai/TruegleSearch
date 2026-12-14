---
title: Truegle OSINT
emoji: 🔎
colorFrom: green
colorTo: blue
sdk: docker
app_port: 7860
pinned: false
---

# Truegle OSINT service

Runs the extended OSINT packages (**PhoneInfoga**, **Sherlock**, **Maigret**, **Holehe**, **GHunt**, **Mosint**, plus **phonenumbers** and **dnstwist**) behind one Bearer-authenticated HTTP API so both Render and Vercel backends stay lightweight and $0.

## Option 1 — 100% Free Local + Cloudflare Tunnel (No Credit Card)

```bash
cd services/osint-python
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt

# Optional one-time GHunt login (stores session in ~/.malfrats)
ghunt login

# Generate a token and start the service locally
export OSINT_SERVICE_TOKEN="replace-with-long-random-hex"
uvicorn app:app --host 127.0.0.1 --port 7860

# Expose over HTTPS to your Render/Vercel backend via free Cloudflare Tunnel:
cloudflared tunnel --url http://localhost:7860
```

Set `OSINT_SERVICE_URL` to the `https://*.trycloudflare.com` URL and `OSINT_SERVICE_TOKEN` to the same token in Render/Vercel env vars.

## Option 2 — Docker (Local or Free Container Host)

```bash
docker build -t truegle-osint services/osint-python
docker run -d --name truegle_osint \
  -p 7860:7860 \
  -e OSINT_SERVICE_TOKEN="replace-with-long-random-hex" \
  -v osint-ghunt-data:/tmp/.malfrats \
  truegle-osint
```

## Verify

```bash
TOKEN=...   URL=http://127.0.0.1:7860

curl -s -H "Authorization: Bearer $TOKEN" $URL/health

curl -s -X POST $URL/phone \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"phone":"5416230460","region":"US"}'
```

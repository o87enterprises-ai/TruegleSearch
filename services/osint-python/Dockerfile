# Free OSINT microservice (Docker SDK / HF Spaces / local Docker).
FROM python:3.11-slim

# dnstwist resolves domains and maigret/sherlock open many sockets; ca-certificates
# prevents TLS failures in slim images. curl + tar let us fetch PhoneInfoga and Mosint binaries.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl tar unzip \
 && rm -rf /var/lib/apt/lists/*

# Best-effort install of PhoneInfoga & Mosint release binaries (non-fatal if offline/rate-limited
# so Python tools still build cleanly). Supports amd64 and arm64.
RUN arch="$(dpkg --print-architecture)" \
 && case "$arch" in \
      amd64) pi_arch="x86_64"; mo_arch="amd64" ;; \
      arm64) pi_arch="arm64";  mo_arch="arm64" ;; \
      *)     pi_arch="";       mo_arch="" ;; \
    esac \
 && if [ -n "$pi_arch" ]; then \
      (curl -fsSL "https://github.com/sundowndev/phoneinfoga/releases/latest/download/phoneinfoga_Linux_${pi_arch}.tar.gz" \
        | tar -xz -C /usr/local/bin phoneinfoga && chmod +x /usr/local/bin/phoneinfoga) || true; \
      (curl -fsSL "https://github.com/alpkeskin/mosint/releases/latest/download/mosint-linux-${mo_arch}" \
        -o /usr/local/bin/mosint && chmod +x /usr/local/bin/mosint) || true; \
    fi

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py .

# Spaces runs as a non-root user; keeping HOME writable stops the OSINT
# libraries failing when they try to cache their site lists or GHunt session.
ENV HOME=/tmp PYTHONUNBUFFERED=1
EXPOSE 7860
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860"]

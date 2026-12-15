# NO PAYMENT. Standing decision from the owner (2026-12-15)

**The owner will not pay for anything for Truegle. No exceptions.**
No billing fixes, no paid plans, no upgrades, no "small" fees, no developer accounts, no
certificates, nothing that needs a payment method. This is final. It is not a question to re-ask.

## What this means for anyone working in this repo (people and AI sessions)

1. **Never propose, plan around, or ask the owner to approve spend.** That includes the Apple
   Developer account ($99/yr), paid GitHub / Vercel / Render / Cloudflare plans, paid CI minutes,
   cloud credits, paid domains and signing certificates.
2. **Never ask the owner to resolve a billing block.** Treat these as permanent facts of the
   environment and route around them:
   - **GitHub Actions is blocked** by an account billing lock ("your account is locked due to a
     billing issue"). No Actions job can run. Do not wait for it, do not ask for it to be fixed.
   - **Vercel (the standby backend) is blocked** ("Account is blocked"). Same rule.
3. **When something needs money, there are only three moves:** (a) find a genuinely free path
   that needs no payment method, (b) do the work locally or in a session instead of on a paid
   service, or (c) shelve it in one line and move on. Do not return to it.
4. **A free tier that demands a card on file is not free** for this project. Skip it.

## What keeps working at $0 (do not break these)
Cloudflare Pages (frontend + previews), Render free web service (live backend), Groq free tier,
Cloudflare Web Analytics. Anything that stops working because a bill went unpaid stays stopped.

## Related
- `docs/AD-POLICY.md`: no ads, so there is no revenue either. Costs are pure expense, so the
  budget is zero.
- `CLAUDE.md` carries this as a permanent fact so every session sees it at the start.

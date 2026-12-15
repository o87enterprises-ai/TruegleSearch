# Truegle for Samsung and LG TVs

Two tiny TV apps (about 60 KB and 12 KB) that open **https://truegle.info** full screen, with the
remote-control mode already built into Truegle (arrow keys + OK, big focus ring, Back works). They
are a window onto the website, so they never need updating and have no tracking and no extra
permissions. When the TV is offline the launcher says so and opens by itself once it's back.

    bash apps/tv/build.sh      # writes apps/tv/dist/  (needs Node 22 + python3; no CI, no accounts)

- `dist/truegle-lg.ipk`: LG webOS. Unsigned, which is what LG expects (LG signs on store submission).
- `dist/truegle-samsung-unsigned.wgt`: Samsung Tizen. A zip that **must be signed** with a Samsung
  certificate before a TV will install it (below).

## Which TVs?
Truegle's website is built for current browsers (Chrome 87 and newer). Smart-TV browsers lag, so expect
this to work on **roughly 2022 and newer** models (webOS 22+, Tizen 6.5/7+) and not on older ones. **Not
confirmed on any real TV yet.** Older TVs should use the cast/phone route or an Android TV / Fire Stick
(see `/get`).

## Install on your own TV (free, Developer Mode)

**LG (webOS):**
1. Make a free LG developer account (webostv.developer.lge.com).
2. On the TV install the **Developer Mode** app from the LG Content Store, sign in, turn Dev Mode and Key Server on.
3. On a computer: `npm i -g @webos-tools/cli`, then `ares-setup-device` (add the TV), then
   `ares-install --device tv truegle-lg.ipk`, then `ares-launch --device tv info.truegle.tv`.
   (LG's Developer Mode has to be renewed from time to time.)

**Samsung (Tizen):**
1. Make a free Samsung developer account and install Tizen Studio (developer.samsung.com/smarttv).
2. In Certificate Manager create a Samsung certificate (needs the TV's DUID), switch the TV to Developer Mode
   (Apps, type 12345, On, enter your computer's IP), reboot the TV.
3. Sign and install `truegle-samsung-unsigned.wgt` with Tizen Studio's Device Manager / `tizen` CLI.

## Store listings
Both stores have free seller accounts as far as we could find (LG Seller Lounge states registration is
free; Samsung Seller Office we could not confirm). **Not attempted**: store review rules often reject apps
that are only a website wrapper, so a listing may be refused. Until one is approved, Developer Mode above is
the route. Nothing here costs money; if a store later wants a fee, we skip it.

## Not verified (read before trusting)
- Nothing has been run on a real Samsung or LG TV. The launcher page, the LG `.ipk` contents and the Samsung
  `.wgt` contents were checked here; the apps themselves were not installed.
- Samsung `config.xml` uses `<tizen:allow-navigation>` and `<access>` so the app may open truegle.info. If a TV
  refuses to leave the launcher, that block is the first thing to adjust.
- Samsung's Back key (keyCode 10009) is handled by Truegle's TV mode (checked with a simulated key).
  LG's Back is plain history navigation (`disableBackHistoryAPI: false`).

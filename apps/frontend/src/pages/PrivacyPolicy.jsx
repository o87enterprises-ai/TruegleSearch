import React from 'react';
import LegalPage, { LegalSection } from '../components/LegalPage';

/* This page is a factual description of what the product does, not marketing.
 * It went stale once already — it described AdSense cookies and an ad-funded
 * rewards program for two months after advertising was removed on 2026-08-24,
 * and it said nothing at all about embedded players, which are the one place a
 * third party genuinely sees the visitor's IP. If you change what Truegle
 * collects, embeds, or calls out to, change this page in the same commit.
 */

const PrivacyPolicy = () => (
  <LegalPage title="Privacy Policy" lastUpdated="December 27, 2026">
    <p>
      Truegle Search ("Truegle", "we", "us") is a privacy-first search engine. This
      policy explains what information we do and do not collect when you use{' '}
      <strong>truegle.info</strong> and our related services. Our guiding principle is
      simple: <strong>no tracking, no profiling, no selling your data.</strong>
    </p>

    <LegalSection heading="Searches">
      <p>
        We do not build a profile of you or your search history, and nothing we keep is tied to
        you: no account, no IP address, no device ID.
      </p>
      <p>
        What we <strong>do</strong> keep: the text of an ordinary search and the mode it was made
        in, as an <strong>anonymous line, for at most 7 days</strong>. It is used only to show
        what is trending, and it is deleted automatically after a week.
        We never keep a search that looks like personal data (an email address, phone number,
        card or ID number, street address, IP address, or a pasted link), and we never keep
        anything searched in <em>Ocean</em> (Privacy/OSINT) mode. Our server request logs record
        the page requested, the response code and the time taken — not the query string, your
        IP address, your referrer or your browser identity — and query text is not written to
        our application logs.
      </p>
      <p>
        Search providers are queried <strong>by our server, not by your browser</strong>. The
        provider therefore sees a request from Truegle, not from you — your IP address is not
        passed on to them.
      </p>
      <p>
        If you choose to enable <em>Search History</em> in Settings, your recent searches are
        saved <strong>locally on your device only</strong> for your convenience. You can clear
        this history, or wipe all local data, at any time from Settings. History is off-limits
        to us because it never leaves your browser.
      </p>
    </LegalSection>

    <LegalSection heading="Advertising: none">
      <p>
        Truegle carries <strong>no advertising of any kind</strong> — no banners, no sponsored
        results, no affiliate placements, and no ad-network code. There are no advertising
        partners, so none can set cookies, read this page, or receive anything about you. This
        is enforced by an automated check that fails our build if ad-network code reappears.
      </p>
    </LegalSection>

    <LegalSection heading="Casting to a TV">
      <p>
        When you cast, your phone sends the page you are on, the clips you play and your play,
        pause and volume presses to your TV through our server. They are <strong>encrypted on your
        phone</strong> with a code only your phone and TV have, so we cannot read them, and nothing
        is stored on our server. The code stays on both devices until you choose Forget my TV or
        make a new one on the TV. Settings, chat and Nearby are never sent.
      </p>
    </LegalSection>

    <LegalSection heading="Nearby location sharing (Android app)">
      <p>
        Off unless you pair with another phone and choose to share. While sharing, your GPS
        positions are recorded on your phone and sent <strong>encrypted, directly over
        Bluetooth</strong>, to that person only. They never reach our servers. Trails older than
        24 hours are dropped, and you can clear them at any time. The person you share with keeps
        what they received on their own phone. If your phone backs up app data, the backup may
        include these trails. While you share, the app runs a background service with a visible
        notification (and a Stop button) so sharing continues with the screen off.
      </p>
    </LegalSection>

    <LegalSection heading="Emergency board and relay (Android app)">
      <p>
        When Nearby is on, your phone may carry short posts from other phones and hand them to
        phones it meets, so they can travel further than one Bluetooth hop. Posts on the emergency
        board are <strong>public</strong>: every phone that carries one can read it, together with
        who posted it (a random device code, not your name) and when. Posts you make are kept on
        your phone for up to 24 hours and handed to nearby phones; we never receive them. You can
        clear the board at any time, but copies already carried by other phones are theirs.
      </p>
    </LegalSection>

    <LegalSection heading="Information We Collect">
      <ul className="list-disc pl-6 space-y-2">
        <li>
          <strong>Account information (optional):</strong> If you create an account, we store
          your email address and an encrypted password (or, if you sign in with Google, the
          basic profile information Google provides). An account is not required to search.
        </li>
        <li>
          <strong>Usage limits:</strong> For features with a free-use cap we track a
          per-account or per-session counter, solely to enforce that cap.
        </li>
        <li>
          <strong>Technical data:</strong> Like most web services, our servers process standard
          request data (such as IP address and browser type) transiently to deliver results,
          prevent abuse, and apply rate limits. We do not use this to identify or track you. Our
          hosting providers, Cloudflare and Render, keep their own technical logs. All traffic to
          truegle.info passes through Cloudflare, so Cloudflare sees your IP address and the pages
          you request.
        </li>
      </ul>
    </LegalSection>

    <LegalSection heading="Cookies & Local Storage">
      <p>
        <strong>Truegle sets no cookies.</strong> There is no cookie-consent banner on this site
        because there is nothing to consent to.
      </p>
      <p>
        We do use your browser's local storage to remember your settings (such as search mode
        and safe-search preference), to keep a copy of the public posts last shown in the home
        page feed so it opens quickly, and, for signed-in users, an authentication token to keep
        you logged in. That data stays on your device and is readable only by Truegle. You can
        clear all Truegle local data at any time from Settings.
      </p>
    </LegalSection>

    <LegalSection heading="Embedded Players & Media">
      <p>
        When you play something in the Truegle player, Reels, or Tube, the media is delivered
        to your browser <strong>directly by the platform that hosts it</strong> — YouTube,
        Vimeo, TikTok, X, Rumble, Odysee, Dailymotion, Reddit or SoundCloud — or{' '}
        <strong>any other site whose own embed you choose to play</strong> (a link you paste,
        or a search result that offers one). Truegle does not relay the stream. This means that platform{' '}
        <strong>sees your IP address and can log the request</strong>, exactly as it would if
        you opened the video on its own site. We would rather say so plainly than let the
        surrounding page imply otherwise.
      </p>
      <p>What we do to limit what those embeds can learn:</p>
      <ul className="list-disc pl-6 space-y-2">
        <li>
          YouTube plays from <strong>youtube-nocookie.com</strong>, which does not set tracking
          cookies unless you press play.
        </li>
        <li>
          <strong>No third-party player scripts run on Truegle pages.</strong> X clips, for
          example, load as a plain frame rather than through X's widget script, so no platform
          code can read the page around it, your settings, or your session.
        </li>
        <li>
          Every embed is <strong>sandboxed</strong>: it cannot navigate your tab away, and it
          cannot reach Truegle's storage.
        </li>
        <li>
          A link from a site Truegle does not know is <strong>read by Truegle's server</strong>,
          not your browser, to find the embed it offers — so that site sees our server at that
          step, not you. Nothing about you is sent with it. Only pressing play loads the site's
          player in your browser, and a site we do not know gets a <strong>stricter
          sandbox</strong>: it cannot open popups or new windows at all.
        </li>
        <li>Do Not Track is signalled to platforms that honour it.</li>
      </ul>
      <p>
        <strong>What this does not do is hide your IP from the platform.</strong> No search
        engine can do that for you; a reputable VPN or Tor can. If you would rather not appear
        at those hosts at all, don't open the embed — the original link is always shown.
      </p>
    </LegalSection>

    <LegalSection heading="Moving Your Lists to Another Device">
      <p>
        Your saved lists live on your device. If you choose <em>Share</em> in Settings →
        Move to another device, your browser encrypts them before upload and we store only that
        scrambled data for up to 24 hours, or until the other device imports it. The key that
        unlocks it is in the part of the link after the &ldquo;#&rdquo;, which is never sent to
        us, so we cannot read it. We store no account, IP address or device information with it.
        If our server is unavailable, the link carries the data itself and nothing is stored.
      </p>
    </LegalSection>

    <LegalSection heading="Analytics">
      <p>
        We count visits with two tools. Neither sets a cookie or gives you an identifier.
      </p>
      <ul className="list-disc pl-6 space-y-2">
        <li>
          <strong>Cloudflare Web Analytics</strong> reports aggregate page views and page-load
          timings.
        </li>
        <li>
          <strong>Optimo Prim3</strong>, our own visit counter, hosted on Cloudflare. Once per
          browser session it sends the path of the page you arrived on, the website that referred
          you (not the page on it), and a campaign tag if it names a search engine or AI
          assistant. It keeps only daily totals by page, source and country. No IP address,
          browser identity or visitor ID is stored with them. A marker in your browser's session
          storage stops a second count.
        </li>
      </ul>
      <p>
        Both honour <strong>Do Not Track</strong> and <strong>Global Privacy Control</strong>:
        if your browser sends either signal, neither one runs.
      </p>
    </LegalSection>

    <LegalSection heading="Third-Party Services">
      <p>To provide search and related features, we send requests to third parties, including:</p>
      <ul className="list-disc pl-6 space-y-2">
        <li>
          <strong>Search &amp; content providers</strong> (e.g. Brave, news and video APIs) to
          fetch the results you request. These are called from our servers, so the provider sees
          Truegle rather than you — but it does see the words you searched.
        </li>
        <li>
          <strong>Services your browser contacts directly</strong>, which therefore see your IP
          address: Google Fonts (on page load); map providers such as OpenStreetMap (some pages
          load map images as soon as they open), which also receive the area you view and any
          place or route you look up on the map; and, only if
          you run an email check, Gravatar (a hash of the address) and XposedOrNot (the address).
        </li>
        <li>
          <strong>Hosted AI providers</strong> (currently including NVIDIA and Groq, with
          fallbacks to others) to write AI answers and chat replies. When you use an AI feature,
          the text of your question — and, for answers, the titles and snippets of the results
          behind it — is sent to one of them. It is sent from our servers, without your IP
          address or account. Each provider has its own retention policy; Green mode uses no AI
          at all. Please don't put secrets in a chat.
        </li>
        <li>
          <strong>Media platforms</strong> whose players you choose to open — see{' '}
          <em>Embedded Players &amp; Media</em> above. These are the exception to the line
          above: they are loaded by your browser and do see your IP.
        </li>
        <li>
          <strong>Stripe</strong> for payment processing. Card details are handled by Stripe and
          never stored on our servers.
        </li>
        <li>
          <strong>OAuth providers</strong> (e.g. Google) if you choose to sign in with them.
        </li>
      </ul>
      <p>
        These providers process data under their own privacy policies. We share only what is
        necessary to fulfill your request.
      </p>
    </LegalSection>

    <LegalSection heading="Your Choices & Rights">
      <ul className="list-disc pl-6 space-y-2">
        <li>Search without an account.</li>
        <li>Turn local search history on or off, and clear it at any time.</li>
        <li>Wipe all local data from your device from Settings.</li>
        <li>
          Request deletion of your account and associated data by emailing us at{' '}
          <a href="mailto:truegleai@proton.me" className="text-blue-400 hover:text-blue-300">
            truegleai@proton.me
          </a>
          .
        </li>
      </ul>
    </LegalSection>

    <LegalSection heading="Children's Privacy">
      <p>
        Truegle is not directed to children under 13, and we do not knowingly collect personal
        information from them.
      </p>
    </LegalSection>

    <LegalSection heading="Changes to This Policy">
      <p>
        We may update this policy from time to time. Material changes will be reflected by the
        "Last updated" date above.
      </p>
    </LegalSection>

    <LegalSection heading="Contact">
      <p>
        Questions about privacy? Email{' '}
        <a href="mailto:truegleai@proton.me" className="text-blue-400 hover:text-blue-300">
          truegleai@proton.me
        </a>
        .
      </p>
    </LegalSection>
  </LegalPage>
);

export default PrivacyPolicy;

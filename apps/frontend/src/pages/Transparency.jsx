import React from 'react';
import LegalPage, { LegalSection } from '../components/LegalPage';

/* Every claim here links to the code behind it. Change the code, change this page. */
const REPO = 'https://github.com/o87enterprises-ai/TruegleSearch';
const Code = ({ path, children }) => (
  <a href={`${REPO}/blob/main/${path}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300">
    {children}
  </a>
);

const Transparency = () => (
  <LegalPage title="Transparency" lastUpdated="December 27, 2026">
    <p>
      What Truegle does with your data, who runs it, and where to check. The whole source code is{' '}
      <a href={REPO} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300">public under the MIT license</a>.
    </p>

    <LegalSection heading="Who runs it and how it is paid for">
      <p>
        Truegle is run by o87 Enterprises. In the founder&rsquo;s words:
      </p>
      <blockquote className="border-l-2 border-white/20 pl-4 italic">
        &ldquo;I fund Truegle 100% myself. It uses free hosting wherever it is available, and any fees
        come straight out of my pocket. I genuinely hate Google and data farms. I created Truegle
        to be a safe, private, innovative way to surf the web, without results swayed by our
        personal opinions and without trying to sell your data to brokers.&rdquo;
      </blockquote>
      <p>
        <a href="https://www.facebook.com/share/1NLVPebAvV/" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300">
          The founder on Facebook
        </a>
        . Truegle carries no advertising, and there is an optional donation link for anyone who
        wants to help.
      </p>
    </LegalSection>

    <LegalSection heading="Check the claims">
      <ul className="list-disc pl-6 space-y-2">
        <li>Ordinary searches are kept without an account or IP address, for at most 7 days: <Code path="apps/backend/services/SearchLog.js">search log</Code>.</li>
        <li>Request logs leave out your IP address, query and browser: <Code path="apps/backend/middleware/requestLog.js">request log</Code>.</li>
        <li>The visit counter sends the page, the referring site and nothing that identifies you: <Code path="apps/frontend/public/t.js">visit counter</Code>.</li>
        <li>Cloudflare Web Analytics is not loaded under Do Not Track or Global Privacy Control: <Code path="apps/frontend/src/utils/analytics.js">analytics loader</Code>.</li>
        <li>The build fails if advertising code appears: <Code path="apps/frontend/scripts/check-ads.mjs">ad check</Code>.</li>
      </ul>
    </LegalSection>

    <LegalSection heading="What has not been verified">
      <p>
        Truegle has <strong>not had an independent security audit</strong>. Publishing the code lets
        you read what it should do; it cannot prove that our servers run exactly that code. Our
        hosting providers, Cloudflare and Render, process your IP address to deliver pages and keep
        their own technical logs.
      </p>
    </LegalSection>

    <LegalSection heading="Report a problem">
      <p>
        Found a flaw, or a claim the code does not support?{' '}
        <Code path="SECURITY.md">How to report it</Code>.
      </p>
    </LegalSection>
  </LegalPage>
);

export default Transparency;

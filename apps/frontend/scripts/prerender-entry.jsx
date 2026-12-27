import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import About from '../src/pages/About.jsx';
import PrivacyPolicy from '../src/pages/PrivacyPolicy.jsx';
import Transparency from '../src/pages/Transparency.jsx';
import TermsOfService from '../src/pages/TermsOfService.jsx';
import Developers from '../src/pages/Developers.jsx';
import PrivacyResourceHub from '../src/pages/PrivacyResourceHub.jsx';
import Blog from '../src/pages/Blog.jsx';
import BlogPost from '../src/pages/BlogPost.jsx';
import HomeStaticContent from './seo/HomeStaticContent.jsx';
import LocalizedHomeContent, { TRANSLATIONS, LOCALES } from './seo/LocalizedHomeContent.jsx';
import { BLOG_POSTS } from '../src/content/blogPosts.jsx';

// Real page components for About/Privacy/Terms/Blog (so the
// prerendered snapshot can never drift from what the live route actually
// renders — they have no browser-only API access at render time, just
// text/links, so renderToStaticMarkup is safe). The landing page is the
// exception: it's 1200+ lines of canvas/window-touching animation, unsafe to
// render in Node, so "/" gets the dedicated static-only HomeStaticContent.
const PAGES = {
  '/': { Component: HomeStaticContent, useRouter: false },
  '/about': { Component: About, useRouter: true },
  '/privacy': { Component: PrivacyPolicy, useRouter: true },
  '/transparency': { Component: Transparency, useRouter: true },
  '/terms': { Component: TermsOfService, useRouter: true },
  '/developers': { Component: Developers, useRouter: true },
  '/privacy-resource-hub': { Component: PrivacyResourceHub, useRouter: true },
  '/blog': { Component: Blog, useRouter: true },
};

// Build-time META for the blog routes so scripts/prerender.mjs can stamp each
// page's <title>/description without duplicating content. The static routes'
// META still lives in prerender.mjs; these get merged in.
export const ROUTE_META = {
  '/developers': {
    title: 'Truegle API — public web search for your own code',
    description:
      'Public documentation for Truegle\u2019s search API: one POST endpoint, no key and no account, JSON web results. Request and response shapes, modes, rate limits and terms.',
  },
  '/blog': {
    title: 'Truegle Blog — Private Search, Filter Bubbles & Seeing the Web Clearly',
    description:
      'Notes on private search, filter bubbles, and seeing the web without a filter — from the team building Truegle, the unbiased and privacy-first search engine.',
  },
};

// Localized landing pages for the top non-English, high-CPM/high-reach markets.
// Each ships its own <html lang> + translated <title>/description so it ranks
// for native-language queries in those regions (hreflang cluster lives in
// index.html and applies to every prerendered page).
for (const lang of LOCALES) {
  const route = `/${lang}`;
  PAGES[route] = { Component: LocalizedHomeContent, useRouter: false, props: { lang } };
  ROUTE_META[route] = {
    title: TRANSLATIONS[lang].title,
    description: TRANSLATIONS[lang].description,
    lang: TRANSLATIONS[lang].htmlLang || lang, // e.g. /pt → pt-BR
  };
}

// One prerendered route per blog post, each rendered with its slug prop so no
// route matching is needed in Node.
for (const post of BLOG_POSTS) {
  const route = `/blog/${post.slug}`;
  PAGES[route] = { Component: BlogPost, useRouter: true, props: { slug: post.slug } };
  ROUTE_META[route] = {
    // seoTitle (optional) is the full <title>, kept under ~60 chars so Google
    // doesn't truncate it; the on-page heading still uses the longer `title`.
    title: post.seoTitle || `${post.title} — Truegle`,
    description: post.description,
  };
}

export const ROUTES = Object.keys(PAGES);

export function renderRoute(route) {
  const entry = PAGES[route];
  if (!entry) throw new Error(`No prerender content registered for "${route}"`);
  const { Component, useRouter, props } = entry;
  const element = useRouter ? (
    <MemoryRouter initialEntries={[route]}>
      <Component {...(props || {})} />
    </MemoryRouter>
  ) : (
    <Component {...(props || {})} />
  );
  return renderToStaticMarkup(element);
}

import React from 'react';
import { Link } from 'react-router-dom';
import { useTutorials } from '../context/TutorialContext';
import EmailSignup from './EmailSignup';

const Footer = () => {
  const { openTutorial } = useTutorials();
  return (
    <footer className="bg-black border-t border-white/10 mt-auto">
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="text-center">
          {/* Newsletter signup (UI only — TODO: wire to email provider) */}
          <div className="mb-5 pb-5 border-b border-white/5">
            <EmailSignup variant="footer" />
          </div>

          {/* Slogan */}
          <p className="text-sm text-white/50 mb-2">
            Truegle. Like G****e but, you know... Better.
          </p>

          {/* Links */}
          <nav className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-white/40 mb-3">
            <Link to="/about" className="hover:text-white/70">About</Link>
            <Link to="/transparency" className="hover:text-white/70">Transparency</Link>
            <Link to="/blog" className="hover:text-white/70">Blog</Link>
            <Link to="/privacy" className="hover:text-white/70">Privacy</Link>
            <Link to="/terms" className="hover:text-white/70">Terms</Link>
            <button type="button" onClick={openTutorial} className="hover:text-white/70">
              Tutorial
            </button>
          </nav>

          {/* Parody Disclaimer */}
          <p className="text-xs text-white/30">
            Truegle is not affiliated with Google LLC. This is a parody site
            demonstrating unbiased search functionality. All site features work
            as described.
          </p>

          {/* Copyright */}
          <p className="text-xs text-white/20 mt-2">
            © {new Date().getFullYear()} Truegle. All rights reserved.
          </p>

          {/* Official o87 credit (Truegle is the sponsor, so that half is omitted here) */}
          <div className="mt-4 pt-4 border-t border-white/5 flex flex-col items-center gap-2 text-xs text-white/40">
            <div className="flex items-center gap-3">
              <span>Property of <b className="text-white/70 font-semibold">o87</b></span>
              <a
                href="https://github.com/o87enterprises-ai"
                target="_blank"
                rel="noopener"
                aria-label="o87 on GitHub"
                className="inline-flex transition hover:-translate-y-0.5 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                <img src="/o87-logo.webp" alt="o87 logo" width="57" height="32" loading="lazy" className="h-8 w-auto" />
              </a>
            </div>
            <p>
              Booking info:{' '}
              <a href="https://o87-portfolio.pages.dev" target="_blank" rel="noopener" className="text-cyan-400 hover:underline">o87-portfolio.pages.dev</a>
              {' · '}
              <a href="tel:+15416230460" className="text-cyan-400 hover:underline">541-623-0460</a>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;

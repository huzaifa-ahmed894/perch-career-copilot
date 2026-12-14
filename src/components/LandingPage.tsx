import { useEffect, type PointerEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { BirdFlight } from './landing/BirdFlight';
import { Reveal, Words, magnet, tilt, useScrollVar } from './landing/motion';
import { Interview, Match, Privacy, Problem, Ribbon, Scam, Score } from './landing/sections';
import './landing/landing.css';

export function LandingPage() {
  const { signInWithGoogle, isSigningIn, authError, clearAuthError } = useAuth();
  const hero = useScrollVar<HTMLElement>(false);
  const progress = useScrollVar<HTMLDivElement>(true);

  useEffect(() => {
    document.documentElement.classList.add('pl-scroll');
    return () => document.documentElement.classList.remove('pl-scroll');
  }, []);

  const parallax = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    e.currentTarget.style.setProperty('--mx', String(e.clientX / window.innerWidth - 0.5));
    e.currentTarget.style.setProperty('--my', String(e.clientY / window.innerHeight - 0.5));
  };

  const signIn = (label: string, className = '') => (
    <button type="button" className={`pl-btn ${className}`} onClick={signInWithGoogle} disabled={isSigningIn} {...magnet}>
      <span>{isSigningIn ? 'Signing in…' : label}</span>
      <span aria-hidden="true">→</span>
    </button>
  );

  return (
    <div className="pl" ref={progress}>
      <div className="pl-progress" aria-hidden="true" />
      <header className="pl-nav">
        <a href="#top" className="pl-logo"><img src="/perch-icon.svg" alt="" width="34" height="34" />Perch<i /></a>
        <nav aria-label="Primary">
          <a href="#match">Job fit</a>
          <a href="#scam">Scam check</a>
          <a href="#interview">Interview</a>
          <a href="#score">Scorecard</a>
        </nav>
        {signIn('Sign in', 'small')}
      </header>

      {authError && (
        <div role="alert" className="pl-error">
          <p>{authError}</p>
          <button type="button" onClick={clearAuthError}>Dismiss</button>
        </div>
      )}

      <BirdFlight />

      <main>
        <section id="top" ref={hero} className="pl-hero" onPointerMove={parallax}>
          <div className="pl-sun" aria-hidden="true" />
          <div className="pl-wrap pl-two">
            <div>
              <h1>
                <span><span>Find your</span></span>
                <span><span><em>perch.</em></span></span>
              </h1>
              <p className="pl-lead">Check your fit for a job, catch scams before you apply, and rehearse the interview out loud.</p>
              <div className="pl-actions">
                {signIn('Sign in with Google')}
                <a href="#problem" className="pl-link">See how it works</a>
              </div>
            </div>
            <div className="pl-float" aria-hidden="true">
              <div className="pl-chip c1" {...tilt}><small>Sample match</small><b>80%</b><div className="pl-mini"><i /></div></div>
              <div className="pl-chip c2" {...tilt}><small>Ayesha asks</small><p>“Tell me about a project you are proud of.”</p></div>
              <div className="pl-chip c3" {...tilt}><small>Scam check</small><p>⚠ Asks for an upfront fee</p></div>
            </div>
          </div>
        </section>

        <Ribbon />
        <Problem />
        <Match />
        <Scam />
        <Interview />
        <Score />
        <Privacy />

        <section id="perch" className="pl-perch">
          <div className="pl-wrap">
            <Words text="Ready when you are." />
            <Reveal delay={200}>
              <p className="pl-lead">Your next interview can be your second time answering those questions.</p>
              <div className="pl-actions">{signIn('Sign in with Google')}</div>
            </Reveal>
          </div>
          <img id="perch-branch" className="pl-branch" src="/bird/branch.webp" alt="A bird resting on a branch" />
          <footer><img src="/perch-icon.svg" alt="" width="24" height="24" />Perch · Career preparation workspace</footer>
        </section>
      </main>
    </div>
  );
}

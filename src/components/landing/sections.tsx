import { useState, type CSSProperties } from 'react';
import { Reveal, Words, tilt, useScrollVar } from './motion';

const vars = (v: Record<string, string | number>) => v as CSSProperties;

export function Ribbon() {
  const ref = useScrollVar<HTMLDivElement>();
  const items = ['CV job-fit', 'Scam check', 'Live voice interview', 'English', 'اردو', 'Roman Urdu', 'Honest scorecard'];
  const row = [...items, ...items, ...items];
  return (
    <div ref={ref} className="pl-ribbon" aria-hidden="true">
      {[0, 1].map((n) => (
        <div key={n} className={`pl-ribbon-band b${n}`}>
          <div className="pl-ribbon-track">{row.map((t, i) => <span key={i}>{t} <b>✦</b></span>)}</div>
        </div>
      ))}
    </div>
  );
}

const SCATTER = [
  { role: 'Junior React Developer', city: 'Lahore', x: -46, y: -150, r: -16 },
  { role: 'Data Entry Associate', city: 'Karachi', x: 120, y: -60, r: 14 },
  { role: 'Support Executive', city: 'Islamabad', x: -130, y: 40, r: 9 },
  { role: 'Marketing Trainee', city: 'Faisalabad', x: 95, y: 150, r: -11 },
  { role: 'QA Intern', city: 'Remote', x: -60, y: 190, r: 18 },
];

export function Problem() {
  const ref = useScrollVar<HTMLElement>(true);
  const line = 'So many postings. Which ones fit you? Which are safe? And what will you say when they ask?'.split(' ');
  return (
    <section id="problem" ref={ref} className="pl-pin pl-problem">
      <div className="pl-sticky pl-wrap pl-two">
        <h2 className="pl-lit">
          {line.map((w, i) => <span key={i} style={vars({ '--i': i / line.length })}>{w} </span>)}
        </h2>
        <div className="pl-scatter">
          {SCATTER.map((c, i) => (
            <div key={c.role} className="pl-jobcard" style={vars({ '--x': c.x, '--y': c.y, '--r': c.r, '--n': i })}>
              <i />
              <div><strong>{c.role}</strong><small>{c.city} · Sample</small></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const SKILLS = ['React', 'JavaScript', 'Git', 'REST APIs', 'Communication'];

export function Match() {
  const [score, setScore] = useState(0);
  const ref = useScrollVar<HTMLElement>(true, (p) => setScore(Math.round(Math.min(1, p / 0.75) * 80)));
  return (
    <section id="match" ref={ref} className="pl-pin pl-match">
      <div className="pl-sticky pl-wrap pl-two">
        <div>
          <Words text="Your CV, measured against the job." />
          <Reveal delay={150}>
            <p className="pl-lead">Upload your CV and paste a posting. Perch compares skills with plain, repeatable maths, then shows what matches and what is missing.</p>
          </Reveal>
          <div className="pl-tags">
            {SKILLS.map((s, i) => (
              <span key={s} className={i === 3 ? 'gap' : ''} style={vars({ '--at': 0.15 + i * 0.11 })}>
                {i === 3 ? `Gap: ${s}` : `✓ ${s}`}
              </span>
            ))}
          </div>
        </div>
        <div className="pl-scene">
          <div className="pl-paper" aria-hidden="true">
            <div className="pl-avatar" />
            {[80, 55, 95, 70, 88, 40, 92, 63, 76].map((w, i) => <i key={i} style={{ width: `${w}%` }} />)}
            <div className="pl-scan" />
          </div>
          <div className="pl-ring" style={vars({ '--v': score })}>
            <div><b>{score}%</b><small>Sample match</small></div>
          </div>
        </div>
      </div>
    </section>
  );
}

const FLAGS = [
  { text: 'Guaranteed Rs. 8,000 daily', label: 'Unrealistic or guaranteed pay claims' },
  { text: 'Pay Rs. 1,500 registration fee', label: 'Asks for money or upfront fees' },
  { text: 'send a photo of your CNIC', label: 'Requests CNIC, bank, or OTP details early' },
  { text: 'WhatsApp only', label: 'WhatsApp-only application contact' },
];

export function Scam() {
  const [found, setFound] = useState<number[]>([]);
  const reveal = (i: number) => setFound((f) => (f.includes(i) ? f : [...f, i]));
  const flag = (i: number) => (
    <button type="button" className={`pl-flag ${found.includes(i) ? 'on' : ''}`} onPointerEnter={() => reveal(i)} onFocus={() => reveal(i)} onClick={() => reveal(i)}>
      {FLAGS[i].text}
    </button>
  );
  const done = found.length === FLAGS.length;
  return (
    <section id="scam" className="pl-block pl-scam">
      <div className="pl-wrap pl-two">
        <Reveal>
          <div className="pl-message" {...tilt}>
            <small>Sample message</small>
            <p>Congratulations! You are selected for an online job. {flag(0)}, no experience needed. {flag(1)} and {flag(2)} to confirm your seat. Contact {flag(3)}.</p>
            <div className={`pl-stamp ${done ? 'on' : ''}`} aria-live="polite">{done ? 'High risk' : ''}</div>
          </div>
        </Reveal>
        <div>
          <Words text="Spot the scam before it spots you." />
          <p className="pl-lead">Hover or tap the underlined phrases. <b>{found.length} of {FLAGS.length}</b> warning signs found.</p>
          <ul className="pl-found">
            {FLAGS.map((f, i) => <li key={f.label} className={found.includes(i) ? 'on' : ''}>{found.includes(i) ? f.label : 'Hidden warning sign'}</li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}

const QUESTIONS: Record<string, string[]> = {
  English: [
    'Tell me about yourself.', 'Why this role at our company?', 'Describe a project you are proud of.', 'How did you handle a hard bug?',
    'Which tools from the job post have you used?', 'Tell me about working in a team.', 'What would you do in your first month?', 'Do you have a question for me?',
  ],
  'Roman Urdu': [
    'Apne baare mein bataiye.', 'Aap yeh role kyun karna chahte hain?', 'Apne kisi project ke baare mein bataiye.', 'Koi mushkil masla aap ne kaise hal kiya?',
    'Job post ke kaun se tools aap ne istemal kiye hain?', 'Team mein kaam ka koi tajurba sunaiye.', 'Pehle mahine mein aap kya karenge?', 'Kya aap mujh se kuch poochna chahenge?',
  ],
};

export function Interview() {
  const [active, setActive] = useState(0);
  const [lang, setLang] = useState('English');
  const ref = useScrollVar<HTMLElement>(true, (p) => setActive(Math.min(7, Math.floor(p * 8.4))));
  const q = QUESTIONS[lang][active];
  return (
    <section id="interview" ref={ref} className="pl-pin pl-interview">
      <div className="pl-sticky">
        <div className="pl-center">
          <Words text="Meet Ayesha, your practice interviewer." />
          <p className="pl-lead">Eight questions shaped by your CV and the job post. Answer by voice or text.</p>
          <div className="pl-langs" role="group" aria-label="Sample question language">
            {Object.keys(QUESTIONS).map((l) => (
              <button key={l} type="button" aria-pressed={l === lang} onClick={() => setLang(l)}>{l}</button>
            ))}
          </div>
        </div>
        <div className="pl-stage">
          <div className="pl-carousel" style={vars({ '--a': active })}>
            {QUESTIONS[lang].map((text, i) => (
              <div key={i} className={`pl-q ${i === active ? 'on' : ''}`} style={vars({ '--i': i })} aria-hidden="true">
                <small>Question {i + 1} of 8</small>{text}
              </div>
            ))}
          </div>
        </div>
        <div className="pl-voice">
          <div className="pl-wave" aria-hidden="true">{Array.from({ length: 36 }, (_, i) => <i key={i} style={vars({ '--i': i })} />)}</div>
          <p key={q} className="pl-caption"><span style={vars({ '--len': q.length })}>{q}</span></p>
          <span className="pl-sr" aria-live="polite">{q}</span>
        </div>
      </div>
    </section>
  );
}

const CATEGORIES = [
  ['Relevance to question', 25, 70, 90],
  ['Concrete evidence', 25, 35, 85],
  ['Clear structure', 15, 45, 85],
  ['Role & tool knowledge', 20, 60, 80],
  ['Communication clarity', 15, 65, 85],
] as const;

export function Score() {
  const [better, setBetter] = useState(false);
  const ref = useScrollVar<HTMLElement>();
  const total = Math.round(CATEGORIES.reduce((sum, c) => sum + c[1] * (better ? c[3] : c[2]), 0) / 100);
  return (
    <section id="score" ref={ref} className="pl-block pl-score">
      <div className="pl-wrap">
        <Words text="See what to fix, and how to say it better." />
        <div className="pl-two top">
          <div className="pl-panel" {...tilt}>
            <div className="pl-total"><b>{total}</b><span>Sample practice score<br />out of 100</span></div>
            {CATEGORIES.map(([name, weight, before, after]) => (
              <div key={name} className="pl-bar">
                <span>{name}<em>{weight}%</em></span>
                <div><i style={vars({ '--w': (better ? after : before) / 100 })} /></div>
              </div>
            ))}
          </div>
          <div>
            <div className={`pl-toggle ${better ? 'after' : ''}`} role="group" aria-label="Compare answers">
              <button type="button" aria-pressed={!better} onClick={() => setBetter(false)}>Your answer</button>
              <button type="button" aria-pressed={better} onClick={() => setBetter(true)}>Stronger answer</button>
            </div>
            <blockquote key={String(better)} className={`pl-answer ${better ? 'good' : ''}`}>
              {better
                ? 'In my final-year project, I built the [feature] in React. Users had trouble with [problem], so I [action]. The result was [measurable outcome].'
                : 'I did a project in React. It was good and I learned many things. I am a hard worker.'}
            </blockquote>
            <p className="pl-note">{better ? 'Names the project, the problem, your action and the result. Fill the brackets with your own facts.' : 'No example, no action, no result. An interviewer has nothing to hold on to.'}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

const PROMISES = [
  ['Your CV file is not kept', 'Raw PDF files are never stored.'],
  ['Sensitive details stay out', 'CNIC numbers, date of birth, religion and home address are not extracted or saved.'],
  ['Advice, not verdicts', 'Scores help you practise. They do not predict or promise a hiring decision.'],
];

export function Privacy() {
  return (
    <section id="privacy" className="pl-block pl-privacy">
      <div className="pl-wrap">
        <Words text="Calm, private and honest." />
        <div className="pl-three">
          {PROMISES.map(([title, body], i) => (
            <Reveal key={title} delay={i * 130}>
              <article {...tilt}><span>0{i + 1}</span><h3>{title}</h3><p>{body}</p></article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

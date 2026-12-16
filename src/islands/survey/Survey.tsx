/** Liz's brand-discovery survey. One question per screen, autosaved to /api/survey/save. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Opt, Q, Room } from '../../data/questions';

export interface WallBrand { id: string; name: string; group: string; logo?: string }
type Answers = Record<string, any>;
type Pos = { r: number; q: number }; // r = -1 welcome, ROOMS.length = thanks; q = -1 room intro
const CHOICES = [
  { id: 'work', label: 'Work for', c: '#0c6b9d' },
  { id: 'advise', label: 'Advise', c: '#2f4a3f' },
  { id: 'board', label: 'Board', c: '#b07d1a' },
  { id: 'partner', label: 'Partner with', c: '#5b3424' },
  { id: 'no', label: 'Not for me', c: '#c4372c' },
] as const;
const POSITIVE = ['work', 'advise', 'board', 'partner'];
const KEY = 'll-survey-v1';

const rand = (n: number) => {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a].map((b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
};
function seeded(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19));
  return () => ((h = Math.imul(h ^ (h >>> 16), 2246822507)), (h = Math.imul(h ^ (h >>> 13), 3266489909)), ((h ^= h >>> 16) >>> 0) / 4294967296);
}
function shuffle<T>(arr: T[], seed: string): T[] {
  const r = seeded(seed);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
};

export default function Survey({ rooms, brands }: { rooms: Room[]; brands: WallBrand[] }) {
  const [id, setId] = useState<{ rid: string; secret: string } | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [pos, setPos] = useState<Pos>({ r: -1, q: 0 });
  const [save, setSave] = useState<'idle' | 'saving' | 'saved' | 'offline'>('idle');
  const [copied, setCopied] = useState(false);
  const dirty = useRef(false);
  const top = useRef<HTMLDivElement>(null);

  // Start: resume link in the hash, then this browser, then a fresh respondent.
  useEffect(() => {
    const m = location.hash.match(/^#resume-([a-z0-9]{16,40})-([a-z0-9]{16,40})$/);
    // #new, or a finished run in this browser, starts a fresh response so the earlier one is kept.
    const fresh = location.hash === '#new';
    if (fresh) history.replaceState(null, '', location.pathname);
    const stored = load();
    const local = fresh || (stored?.pos && stored.pos.r >= rooms.length) ? null : stored;
    if (m) {
      const who = { rid: m[1], secret: m[2] };
      setId(who);
      history.replaceState(null, '', location.pathname);
      fetch('/api/survey/load', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(who) })
        .then((r) => r.json())
        .then((d: any) => {
          if (d.ok) {
            setAnswers(d.answers || {});
            setPos(d.pos || { r: -1, q: 0 });
          }
        })
        .catch(() => {});
    } else if (local?.rid) {
      setId({ rid: local.rid, secret: local.secret });
      setAnswers(local.answers || {});
      setPos(local.pos || { r: -1, q: 0 });
    } else setId({ rid: rand(24), secret: rand(24) });
  }, []);

  // Keep a local copy at once; send to the server a moment after the last change.
  useEffect(() => {
    if (!id) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...id, answers, pos }));
    } catch {}
    if (!dirty.current) return;
    setSave('saving');
    const t = setTimeout(() => {
      fetch('/api/survey/save', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...id, answers, pos, done: pos.r >= rooms.length }),
      })
        .then((r) => r.json())
        .then((d: any) => setSave(d.ok ? 'saved' : 'offline'))
        .catch(() => setSave('offline'));
    }, 1200);
    return () => clearTimeout(t);
  }, [answers, pos, id]);

  const set = (qid: string, v: any) => {
    dirty.current = true;
    setAnswers((a) => ({ ...a, [qid]: typeof v === 'function' ? v(a[qid]) : v }));
  };
  const go = (p: Pos) => {
    dirty.current = true;
    setPos(p);
    requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const next = () => {
    if (pos.r < 0) return go({ r: 0, q: -1 });
    const room = rooms[pos.r];
    if (pos.q < room.questions.length - 1) return go({ r: pos.r, q: pos.q + 1 });
    go({ r: pos.r + 1, q: -1 });
  };
  const back = () => {
    if (pos.r < 0) return;
    if (pos.q > -1) return go({ r: pos.r, q: pos.q - 1 });
    if (pos.r === 0) return go({ r: -1, q: 0 });
    go({ r: pos.r - 1, q: rooms[pos.r - 1].questions.length - 1 });
  };

  const total = rooms.reduce((n, r) => n + r.questions.length, 0);
  const done = pos.r < 0 ? 0 : pos.r >= rooms.length ? total : rooms.slice(0, pos.r).reduce((n, r) => n + r.questions.length, 0) + Math.max(0, pos.q);
  const room = pos.r >= 0 && pos.r < rooms.length ? rooms[pos.r] : null;
  const colour = room?.colour ?? '#14213d';
  const resumeLink = id ? `${location.origin}/survey#resume-${id.rid}-${id.secret}` : '';
  const copyResume = async () => {
    try {
      await navigator.clipboard.writeText(resumeLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };

  if (!id) return <p class="sv-loading">Laying out the cloth…</p>;

  return (
    <div class="sv" style={{ '--room': colour } as any} ref={top}>
      <div class="sv-tape" aria-label={`Progress: ${Math.round((done / total) * 100)}%`}>
        {rooms.map((r, i) => (
          <button
            key={r.id}
            class={`sv-tape-seg${pos.r === i ? ' on' : ''}${pos.r > i ? ' past' : ''}`}
            style={{ '--c': r.colour, flexGrow: r.questions.length } as any}
            onClick={() => (pos.r >= 0 ? go({ r: i, q: -1 }) : undefined)}
            disabled={pos.r < 0}
            title={r.name}
          >
            <span>{r.name}</span>
          </button>
        ))}
      </div>
      <div class="sv-meta">
        <span>{pos.r < 0 ? 'Welcome' : room ? `${room.name} · ${pos.q < 0 ? 'Introduction' : `${pos.q + 1} of ${room.questions.length}`}` : 'Finished'}</span>
        <span class={`sv-save ${save}`}>{save === 'saving' ? 'Saving…' : save === 'saved' ? 'Saved' : save === 'offline' ? 'Saved on this device' : ''}</span>
      </div>

      {pos.r < 0 && <Welcome rooms={rooms} onStart={next} resumed={done > 0 || Object.keys(answers).length > 0} />}

      {room && pos.q < 0 && (
        <section class="sv-room">
          <p class="sv-kicker">Room {pos.r + 1} of {rooms.length} · about {room.minutes} minutes</p>
          <h1 class="sv-h1">{room.name}</h1>
          <p class="sv-tag">{room.tag}</p>
          <p class="sv-lede">{room.intro}</p>
          <Nav onBack={back} onNext={next} nextLabel="Begin this room" />
        </section>
      )}

      {room && pos.q >= 0 && (
        <section class="sv-q" key={room.questions[pos.q].id}>
          <Question q={room.questions[pos.q]} value={answers[room.questions[pos.q].id]} set={(v: any) => set(room.questions[pos.q].id, v)} answers={answers} setAny={set} brands={brands} seed={id.rid} />
          <Nav onBack={back} onNext={next} nextLabel={pos.q === room.questions.length - 1 ? (pos.r === rooms.length - 1 ? 'Finish' : 'Next room') : 'Next'} />
        </section>
      )}

      {pos.r >= rooms.length && (
        <section class="sv-room sv-thanks">
          <p class="sv-kicker">All stitched</p>
          <h1 class="sv-h1">Thank you, Liz.</h1>
          <p class="sv-lede">
            That was a lot of honesty, and it’s been received with care. Your answers have gone to Al only. Nothing here will be shared or published, and nothing you said will be quoted back to anyone without your say-so.
          </p>
          <p class="sv-lede">The next time you hear about this, it will be as a strategy cut to your measure.</p>
          <p class="sv-hand">bespoke, never off the rack</p>
          <button class="sv-link" onClick={() => go({ r: rooms.length - 1, q: rooms[rooms.length - 1].questions.length - 1 })}>
            ← Go back and change something
          </button>
        </section>
      )}

      {pos.r >= 0 && pos.r < rooms.length && (
        <footer class="sv-foot">
          <span>Your answers save as you go. To carry on later on another device, keep this link private:</span>
          <button class="sv-link" onClick={copyResume}>{copied ? 'Copied' : 'Copy my resume link'}</button>
        </footer>
      )}
    </div>
  );
}

function Welcome({ rooms, onStart, resumed }: { rooms: Room[]; onStart: () => void; resumed: boolean }) {
  const mins = rooms.reduce((n, r) => n + r.minutes, 0);
  return (
    <section class="sv-room sv-welcome">
      <p class="sv-kicker">A fitting, not a form</p>
      <h1 class="sv-h1">Liz, let’s take your measurements.</h1>
      <p class="sv-lede">
        Seven rooms, about {mins} minutes in all. There are no right answers and most questions have no wrong end: you’ll be choosing between good things, sorting, ranking and spending points. Some questions come at things sideways. That’s on purpose.
      </p>
      <ul class="sv-rooms">
        {rooms.map((r) => (
          <li key={r.id} style={{ '--c': r.colour } as any}>
            <b>{r.name}</b>
            <span>{r.tag}</span>
          </li>
        ))}
      </ul>
      <p class="sv-small">Everything saves as you go, so you can stop and come back. Only Al will see your answers. Skip anything you’d rather not answer.</p>
      <button class="sv-btn" onClick={onStart}>{resumed ? 'Carry on where I left off' : 'Begin the fitting'}</button>
    </section>
  );
}

function Nav({ onBack, onNext, nextLabel }: { onBack: () => void; onNext: () => void; nextLabel: string }) {
  return (
    <div class="sv-nav">
      <button class="sv-btn ghost" onClick={onBack}>← Back</button>
      <button class="sv-btn" onClick={onNext}>{nextLabel} →</button>
    </div>
  );
}

function Head({ q }: { q: Q }) {
  return (
    <header class="sv-qhead">
      <h2 class="sv-h2">{q.title}</h2>
      {'hint' in q && q.hint && <p class="sv-hint">{q.hint}</p>}
    </header>
  );
}

function Question(p: { q: Q; value: any; set: (v: any) => void; answers: Answers; setAny: (id: string, v: any) => void; brands: WallBrand[]; seed: string }) {
  const { q } = p;
  switch (q.kind) {
    case 'sliders':
      return <Sliders {...p} q={q} />;
    case 'sort':
    case 'people':
      return <Sort {...p} q={q} />;
    case 'pick':
      return <Pick {...p} q={q} />;
    case 'rank':
      return <Rank {...p} q={q} />;
    case 'points':
      return <Points {...p} q={q} />;
    case 'scale':
      return <Scale {...p} q={q} />;
    case 'text':
      return <Texts {...p} q={q} />;
    case 'brandwall':
      return <BrandWall {...p} q={q} />;
    case 'brandrank':
      return <BrandRank {...p} q={q} />;
    default:
      return null;
  }
}

function Sliders({ q, value = {}, set }: { q: Extract<Q, { kind: 'sliders' }>; value?: Record<string, number>; set: (v: any) => void }) {
  return (
    <>
      <Head q={q} />
      <div class="sv-sliders">
        {q.pairs.map(([id, l, r]) => {
          const v = value[id];
          return (
            <div class={`sv-slider${v === undefined ? ' untouched' : ''}`} key={id}>
              <div class="sv-ends">
                <span class={v !== undefined && v < 45 ? 'lean' : ''}>{l}</span>
                <span class={v !== undefined && v > 55 ? 'lean' : ''}>{r}</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={v ?? 50}
                aria-label={`${l} or ${r}`}
                onInput={(e) => {
                  const n = Number((e.target as HTMLInputElement).value);
                  set((old: any) => ({ ...(old || {}), [id]: n }));
                }}
              />
            </div>
          );
        })}
      </div>
    </>
  );
}

function Chips({ buckets, value, onPick, name }: { buckets: Opt[]; value?: string; onPick: (b: string | undefined) => void; name: string }) {
  return (
    <div class="sv-chips" role="radiogroup" aria-label={name}>
      {buckets.map((b, i) => (
        <button key={b.id} role="radio" aria-checked={value === b.id} class={`sv-chip c${i}${value === b.id ? ' on' : ''}`} onClick={() => onPick(value === b.id ? undefined : b.id)}>
          {b.label}
        </button>
      ))}
    </div>
  );
}

function Sort({ q, value = {}, set, answers, setAny }: { q: Extract<Q, { kind: 'sort' | 'people' }>; value?: Record<string, string>; set: (v: any) => void; answers: Answers; setAny: (id: string, v: any) => void }) {
  const n = Object.keys(value).length;
  return (
    <>
      <Head q={q} />
      <p class="sv-count">{n} of {q.items.length} placed</p>
      <div class="sv-sort">
        {q.items.map((it) => (
          <div class={`sv-row${value[it.id] ? ' set' : ''}`} key={it.id}>
            <span class="sv-row-label">{it.label}</span>
            <Chips
              name={it.label}
              buckets={q.buckets}
              value={value[it.id]}
              onPick={(b) =>
                set((old: any) => {
                  const nv = { ...(old || {}) };
                  if (b) nv[it.id] = b;
                  else delete nv[it.id];
                  return nv;
                })
              }
            />
          </div>
        ))}
      </div>
      {q.kind === 'people' && (
        <div class="sv-own">
          <p class="sv-hint">Anyone missing? Add them and where they sit.</p>
          {Array.from({ length: q.own }, (_, i) => {
            const k = `${q.id}-own`;
            const own: { name: string; b?: string }[] = answers[k] || [];
            const row = own[i] || { name: '' };
            const upd = (r: { name: string; b?: string }) =>
              setAny(k, (old: any) => {
                const a = [...(old || [])];
                a[i] = r;
                return a;
              });
            return (
              <div class="sv-row" key={i}>
                <input class="sv-input" placeholder="Name" value={row.name} maxLength={80} onInput={(e) => upd({ ...row, name: (e.target as HTMLInputElement).value })} />
                <Chips name={`Own ${i + 1}`} buckets={q.buckets} value={row.b} onPick={(b) => upd({ ...row, b })} />
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function Pick({ q, value = { sel: [] }, set }: { q: Extract<Q, { kind: 'pick' }>; value?: { sel: string[]; why?: string }; set: (v: any) => void }) {
  const sel = value.sel || [];
  const toggle = (id: string) => {
    let s = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
    if (q.max === 1) s = sel.includes(id) ? [] : [id];
    else if (s.length > q.max) return;
    set({ ...value, sel: s });
  };
  const swatches = q.options.some((o) => o.swatch);
  const long = q.options.some((o) => (o.sub?.length ?? 0) > 60);
  return (
    <>
      <Head q={q} />
      {q.max > 1 && <p class="sv-count">{sel.length} of {q.max} chosen</p>}
      <div class={`sv-cards${swatches ? ' swatches' : ''}${long ? ' long' : ''}`}>
        {q.options.map((o) => (
          <button key={o.id} class={`sv-card${sel.includes(o.id) ? ' on' : ''}`} aria-pressed={sel.includes(o.id)} onClick={() => toggle(o.id)}>
            {o.swatch && <span class="sv-swatch" style={{ background: o.swatch }} />}
            <b>{o.label}</b>
            {o.sub && <span>{o.sub}</span>}
          </button>
        ))}
      </div>
      {q.why && (
        <label class="sv-why">
          <span>{q.why}</span>
          <textarea class="sv-input" rows={2} maxLength={1500} value={value.why || ''} onInput={(e) => set({ ...value, sel, why: (e.target as HTMLTextAreaElement).value })} />
        </label>
      )}
    </>
  );
}

function Ordered({ items, order, setOrder, labels }: { items: Opt[]; order: string[]; setOrder: (o: string[]) => void; labels?: Record<string, any> }) {
  const [drag, setDrag] = useState<string | null>(null);
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    const o = [...order];
    [o[i], o[j]] = [o[j], o[i]];
    setOrder(o);
  };
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  return (
    <ol class="sv-rank">
      {order.map((id, i) => (
        <li
          key={id}
          draggable
          class={drag === id ? 'drag' : ''}
          onDragStart={() => setDrag(id)}
          onDragEnd={() => setDrag(null)}
          onDragOver={(e) => {
            e.preventDefault();
            if (!drag || drag === id) return;
            const o = order.filter((x) => x !== drag);
            o.splice(o.indexOf(id) + (order.indexOf(drag) < i ? 1 : 0), 0, drag);
            setOrder(o);
          }}
        >
          <span class="sv-rank-n">{i + 1}</span>
          <span class="sv-rank-l">{labels?.[id] ?? byId[id]?.label ?? id}</span>
          <span class="sv-rank-b">
            <button aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0}>↑</button>
            <button aria-label="Move down" onClick={() => move(i, 1)} disabled={i === order.length - 1}>↓</button>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Rank({ q, value, set, answers, setAny, seed }: { q: Extract<Q, { kind: 'rank' }>; value?: string[]; set: (v: any) => void; answers: Answers; setAny: (id: string, v: any) => void; seed: string }) {
  const initial = useMemo(() => shuffle(q.items.map((i) => i.id), seed + q.id), [q.id]);
  const order = value && value.length === q.items.length ? value : initial;
  return (
    <>
      <Head q={q} />
      <p class="sv-count">{value ? 'Your order is saved' : 'Start by moving your favourite to the top'}</p>
      <Ordered items={q.items} order={order} setOrder={set} />
      {q.other && (
        <label class="sv-why">
          <span>Your own, if none of these quite fits (and where it would rank)</span>
          <input class="sv-input" maxLength={300} value={answers[`${q.id}-other`] || ''} onInput={(e) => setAny(`${q.id}-other`, (e.target as HTMLInputElement).value)} />
        </label>
      )}
    </>
  );
}

const PAL = ['#0c6b9d', '#c4372c', '#b07d1a', '#2f4a3f', '#5b3424', '#26406b', '#d9902f', '#14213d', '#8a3f6b', '#3d7d74'];
function Points({ q, value = {}, set }: { q: Extract<Q, { kind: 'points' }>; value?: Record<string, number>; set: (v: any) => void }) {
  const used = Object.values(value).reduce((a, b) => a + (b || 0), 0);
  const left = 100 - used;
  const adj = (id: string, d: number) => {
    const cur = value[id] || 0;
    const n = Math.max(0, Math.min(cur + Math.min(d, left), 100));
    set({ ...value, [id]: n });
  };
  return (
    <>
      <Head q={q} />
      <div class="sv-bank">
        <div class="sv-bank-bar">
          {q.items.map((it, i) => (value[it.id] ? <span key={it.id} style={{ width: `${value[it.id]}%`, background: PAL[i % PAL.length] }} title={`${it.label}: ${value[it.id]}`} /> : null))}
        </div>
        <b class={left === 0 ? 'full' : ''}>{left === 0 ? 'All 100 spent' : `${left} points left`}</b>
      </div>
      <div class="sv-points">
        {q.items.map((it, i) => (
          <div class="sv-pt" key={it.id} style={{ '--c': PAL[i % PAL.length] } as any}>
            <span class="sv-pt-l">{it.label}</span>
            <span class="sv-pt-c">
              <button aria-label={`Less ${it.label}`} onClick={() => adj(it.id, -5)}>−</button>
              <b>{value[it.id] || 0}</b>
              <button aria-label={`More ${it.label}`} onClick={() => adj(it.id, 5)} disabled={left === 0}>+</button>
            </span>
          </div>
        ))}
      </div>
      {used > 0 && (
        <button class="sv-link" onClick={() => set({})}>
          Start again
        </button>
      )}
    </>
  );
}

function Scale({ q, value = {}, set }: { q: Extract<Q, { kind: 'scale' }>; value?: Record<string, number>; set: (v: any) => void }) {
  return (
    <>
      <Head q={q} />
      <div class="sv-scale-ends">
        <span>1 · {q.ends[0]}</span>
        <span>5 · {q.ends[1]}</span>
      </div>
      <div class="sv-sort">
        {q.items.map((it) => (
          <div class={`sv-row${value[it.id] ? ' set' : ''}`} key={it.id}>
            <span class="sv-row-label">{it.label}</span>
            <div class="sv-dots" role="radiogroup" aria-label={it.label}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} role="radio" aria-checked={value[it.id] === n} class={`sv-dot d${n}${value[it.id] === n ? ' on' : ''}`} onClick={() => set({ ...value, [it.id]: value[it.id] === n ? undefined : n })}>
                  {n}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Texts({ q, value = {}, set }: { q: Extract<Q, { kind: 'text' }>; value?: Record<string, string>; set: (v: any) => void }) {
  return (
    <>
      <Head q={q} />
      <div class="sv-texts">
        {q.prompts.map((p) => (
          <label class="sv-why" key={p.id}>
            <span>
              {p.label}
              {p.optional && <i> (optional)</i>}
            </span>
            <textarea class="sv-input" rows={p.long ? 4 : 2} maxLength={4000} value={value[p.id] || ''} onInput={(e) => set({ ...value, [p.id]: (e.target as HTMLTextAreaElement).value })} />
          </label>
        ))}
      </div>
    </>
  );
}

function Logo({ b }: { b: WallBrand }) {
  const [bad, setBad] = useState(false);
  if (b.logo && !bad) return <img src={b.logo} alt={b.name} loading="lazy" onError={() => setBad(true)} />;
  return <span class="sv-wordmark">{b.name}</span>;
}

function BrandWall({ q, value = {}, set, brands, seed }: { q: Extract<Q, { kind: 'brandwall' }>; value?: Record<string, { c?: string; h?: boolean; r?: string }>; set: (v: any) => void; brands: WallBrand[]; seed: string }) {
  const groups = useMemo(() => shuffle([...new Set(brands.map((b) => b.group))], seed + 'groups'), []);
  const [tab, setTab] = useState(groups[0]);
  const shown = useMemo(() => shuffle(brands.filter((b) => b.group === tab), seed + tab), [tab]);
  const upd = (id: string, patch: { c?: string; h?: boolean; r?: string }) =>
    set((old: any) => {
      const cur = { ...((old || {})[id] || {}), ...patch };
      if (patch.c === undefined && 'c' in patch) delete cur.c;
      return { ...(old || {}), [id]: cur };
    });
  const doneIn = (g: string) => brands.filter((b) => b.group === g && value[b.id]?.c).length;
  const total = brands.filter((b) => value[b.id]?.c).length;
  const gi = groups.indexOf(tab);
  return (
    <>
      <Head q={q} />
      <p class="sv-count">{total} of {brands.length} sorted across {groups.length} shelves</p>
      <div class="sv-tabs" role="tablist">
        {groups.map((g) => (
          <button key={g} role="tab" aria-selected={g === tab} class={g === tab ? 'on' : ''} onClick={() => setTab(g)}>
            {g}
            <small>
              {doneIn(g)}/{brands.filter((b) => b.group === g).length}
            </small>
          </button>
        ))}
      </div>
      <div class="sv-wall">
        {shown.map((b) => {
          const v = value[b.id] || {};
          const ch = CHOICES.find((c) => c.id === v.c);
          return (
            <article class={`sv-brand${v.c ? ' set' : ''}`} key={b.id} style={ch ? ({ '--c': ch.c } as any) : undefined}>
              <div class="sv-logo">
                <Logo b={b} />
                <button class={`sv-heart${v.h ? ' on' : ''}`} aria-pressed={!!v.h} aria-label={`I admire ${b.name}`} onClick={() => upd(b.id, { h: !v.h })}>
                  {v.h ? '♥' : '♡'}
                </button>
              </div>
              <b class="sv-bname">{b.name}</b>
              <div class="sv-bchoices">
                {CHOICES.map((c) => (
                  <button key={c.id} class={v.c === c.id ? 'on' : ''} style={{ '--c': c.c } as any} aria-pressed={v.c === c.id} onClick={() => upd(b.id, { c: v.c === c.id ? undefined : c.id })}>
                    {c.label}
                  </button>
                ))}
              </div>
              {(v.c || v.h) && (
                <input class="sv-input sm" placeholder="What does it make you feel? (one line)" maxLength={240} value={v.r || ''} onInput={(e) => upd(b.id, { r: (e.target as HTMLInputElement).value })} />
              )}
            </article>
          );
        })}
      </div>
      {gi < groups.length - 1 && (
        <button class="sv-btn ghost wide" onClick={() => setTab(groups[gi + 1])}>
          Next shelf: {groups[gi + 1]} →
        </button>
      )}
    </>
  );
}

function BrandRank({ q, answers, value, set, brands }: { q: Extract<Q, { kind: 'brandrank' }>; answers: Answers; value?: string[]; set: (v: any) => void; brands: WallBrand[] }) {
  const wall = answers.brands || {};
  const pool = brands.filter((b) => POSITIVE.includes(wall[b.id]?.c));
  const top = (value || []).filter((id) => pool.some((b) => b.id === id));
  const items = pool.map((b) => ({ id: b.id, label: b.name }));
  const labels = Object.fromEntries(pool.map((b) => [b.id, b.name]));
  if (!pool.length)
    return (
      <>
        <Head q={q} />
        <p class="sv-lede">You haven’t put anything in Work for, Advise, Board or Partner with yet. Go back to the wall, or move on.</p>
      </>
    );
  return (
    <>
      <Head q={q} />
      <p class="sv-count">{top.length} of {Math.min(10, pool.length)} chosen. Tap to add, then put them in order.</p>
      <div class="sv-pool">
        {pool.map((b) => {
          const on = top.includes(b.id);
          return (
            <button key={b.id} class={`sv-chip${on ? ' on' : ''}`} disabled={!on && top.length >= 10} onClick={() => set(on ? top.filter((x) => x !== b.id) : [...top, b.id])}>
              {b.name}
            </button>
          );
        })}
      </div>
      {top.length > 0 && <Ordered items={items} order={top} setOrder={set} labels={labels} />}
    </>
  );
}

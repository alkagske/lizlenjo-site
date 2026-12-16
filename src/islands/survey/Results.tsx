/** Al's private results view for /survey. Needs the results key; reads /api/survey/results. */
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Opt, Q, Room } from '../../data/questions';

type Brand = { id: string; name: string; group: string; decoy?: boolean; note?: string };
type Resp = { rid: string; answers: Record<string, any>; status: string; created_at: string; updated_at: string; finished_at: string | null; user_agent: string };
const KEY = 'll-survey-results-key';
const CH: Record<string, [string, string]> = {
  work: ['Work for', '#0c6b9d'],
  advise: ['Advise', '#2f4a3f'],
  board: ['Board', '#b07d1a'],
  partner: ['Partner with', '#5b3424'],
  no: ['Not for me', '#c4372c'],
};
const PAL = ['#0c6b9d', '#c4372c', '#b07d1a', '#2f4a3f', '#5b3424', '#26406b', '#d9902f', '#14213d', '#8a3f6b', '#3d7d74'];
const when = (s: string | null) => (s ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }).format(new Date(s)) : '—');

export default function Results({ rooms }: { rooms: Room[] }) {
  const [key, setKey] = useState('');
  const [data, setData] = useState<{ brands: Brand[]; responses: Resp[]; exported_at: string } | null>(null);
  const [err, setErr] = useState('');
  const [sel, setSel] = useState(0);
  const [copied, setCopied] = useState(false);

  const fetchAll = async (k: string) => {
    setErr('');
    try {
      const r = await fetch('/api/survey/results', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: k }) });
      const d: any = await r.json();
      if (!d.ok) throw new Error(d.error || 'Could not load');
      try {
        localStorage.setItem(KEY, k);
      } catch {}
      setData(d);
      setSel(Math.max(0, d.responses.length - 1));
    } catch (e: any) {
      setErr(e.message);
    }
  };
  useEffect(() => {
    let k = '';
    try {
      k = localStorage.getItem(KEY) || '';
    } catch {}
    if (k) {
      setKey(k);
      fetchAll(k);
    }
  }, []);

  const exportText = useMemo(() => (data ? JSON.stringify({ exported_at: data.exported_at, questions: rooms, brands: data.brands, responses: data.responses }, null, 1) : ''), [data]);
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportText], { type: 'application/json' }));
    a.download = `liz-survey-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };

  if (!data)
    return (
      <section class="sv-room">
        <p class="sv-kicker">Fitting notes</p>
        <h1 class="sv-h1">Results, for Al only.</h1>
        <form
          class="sv-keyform"
          onSubmit={(e) => {
            e.preventDefault();
            fetchAll(key.trim());
          }}
        >
          <label class="sv-why">
            <span>Results key</span>
            <input class="sv-input" type="password" autocomplete="off" value={key} onInput={(e) => setKey((e.target as HTMLInputElement).value)} />
          </label>
          <button class="sv-btn">Open</button>
        </form>
        {err && <p class="sv-err">{err}</p>}
      </section>
    );

  const r = data.responses[sel];
  return (
    <div class="rs">
      <section class="rs-head">
        <div>
          <p class="sv-kicker">Fitting notes</p>
          <h1 class="sv-h1">{data.responses.length ? (r.status === 'finished' ? 'Liz has finished.' : 'In progress.') : 'No answers yet.'}</h1>
          {r && (
            <p class="sv-small">
              Started {when(r.created_at)} · last saved {when(r.updated_at)}
              {r.finished_at ? ` · finished ${when(r.finished_at)}` : ''}
            </p>
          )}
        </div>
        <div class="rs-actions">
          {data.responses.length > 1 && (
            <select class="sv-input" value={sel} onChange={(e) => setSel(Number((e.target as HTMLSelectElement).value))}>
              {data.responses.map((x, i) => (
                <option value={i} key={x.rid}>
                  Response {i + 1} · {x.status} · {when(x.updated_at)}
                </option>
              ))}
            </select>
          )}
          <button class="sv-btn ghost" onClick={() => fetchAll(key)}>Refresh</button>
          <button class="sv-btn ghost" onClick={copy}>{copied ? 'Copied' : 'Copy JSON'}</button>
          <button class="sv-btn" onClick={download}>Download JSON</button>
        </div>
      </section>
      {r && <BrandSummary a={r.answers} brands={data.brands} />}
      {r &&
        rooms.map((room) => (
          <section class="rs-room" key={room.id} style={{ '--room': room.colour } as any}>
            <h2 class="sv-h2">{room.name}</h2>
            {room.questions.map((q) => (q.kind === 'brandwall' ? null : <Answer key={q.id} q={q} a={r.answers} brands={data.brands} />))}
          </section>
        ))}
    </div>
  );
}

const lab = (opts: Opt[], id: string) => opts.find((o) => o.id === id)?.label ?? id;

function Answer({ q, a, brands }: { q: Q; a: Record<string, any>; brands: Brand[] }) {
  const v = a[q.id];
  const empty = <p class="rs-empty">No answer</p>;
  let body: any = empty;
  if (q.kind === 'sliders' && v)
    body = (
      <div class="rs-sliders">
        {q.pairs.map(([id, l, rt]) => (
          <div class="rs-sl" key={id}>
            <span class={v[id] !== undefined && v[id] < 45 ? 'lean' : ''}>{l}</span>
            <span class="rs-track">{v[id] !== undefined && <i style={{ left: `${v[id]}%` }} />}</span>
            <span class={v[id] !== undefined && v[id] > 55 ? 'lean' : ''}>{rt}</span>
          </div>
        ))}
      </div>
    );
  if ((q.kind === 'sort' || q.kind === 'people') && (v || a[`${q.id}-own`])) {
    const own: { name: string; b?: string }[] = (a[`${q.id}-own`] || []).filter((x: any) => x?.name);
    body = (
      <div class="rs-buckets">
        {q.buckets.map((b, i) => {
          const its = q.items.filter((it) => v?.[it.id] === b.id).map((it) => it.label);
          own.filter((o) => o.b === b.id).forEach((o) => its.push(`${o.name} (added)`));
          return (
            <div key={b.id} style={{ '--c': PAL[i] } as any}>
              <b>{b.label}</b>
              <p>{its.length ? its.join(' · ') : '—'}</p>
            </div>
          );
        })}
      </div>
    );
  }
  if (q.kind === 'pick' && v?.sel)
    body = (
      <>
        <p class="rs-pick">{v.sel.length ? v.sel.map((id: string) => (q.options.find((o) => o.id === id)?.sub && q.options[0].label.length < 3 ? `${lab(q.options, id)}: ${q.options.find((o) => o.id === id)?.sub}` : lab(q.options, id))).join(' · ') : '—'}</p>
        {v.why && <blockquote>{v.why}</blockquote>}
      </>
    );
  if (q.kind === 'rank' && (v || a[`${q.id}-other`]))
    body = (
      <>
        {v && (
          <ol class="rs-ol">
            {v.map((id: string) => (
              <li key={id}>{lab(q.items, id)}</li>
            ))}
          </ol>
        )}
        {a[`${q.id}-other`] && <blockquote>Own: {a[`${q.id}-other`]}</blockquote>}
      </>
    );
  if (q.kind === 'points' && v) {
    const rows = q.items.map((it, i) => ({ l: it.label, n: v[it.id] || 0, c: PAL[i % PAL.length] })).sort((x, y) => y.n - x.n);
    body = (
      <div class="rs-bars">
        {rows.map((x) => (
          <div key={x.l}>
            <span>{x.l}</span>
            <span class="rs-bar">
              <i style={{ width: `${x.n}%`, background: x.c }} />
            </span>
            <b>{x.n}</b>
          </div>
        ))}
      </div>
    );
  }
  if (q.kind === 'scale' && v) {
    const rows = q.items.map((it) => ({ l: it.label, n: v[it.id] })).sort((x, y) => (y.n || 0) - (x.n || 0));
    body = (
      <div class="rs-bars">
        {rows.map((x) => (
          <div key={x.l}>
            <span>{x.l}</span>
            <span class="rs-bar">{x.n ? <i style={{ width: `${x.n * 20}%`, background: '#0c6b9d' }} /> : null}</span>
            <b>{x.n ?? '–'}</b>
          </div>
        ))}
      </div>
    );
  }
  if (q.kind === 'text' && v)
    body = (
      <dl class="rs-dl">
        {q.prompts.map((p) => (
          <div key={p.id}>
            <dt>{p.label}</dt>
            <dd>{v[p.id] || '—'}</dd>
          </div>
        ))}
      </dl>
    );
  if (q.kind === 'brandrank' && v?.length) {
    const nm = Object.fromEntries(brands.map((b) => [b.id, b.name]));
    body = (
      <ol class="rs-ol">
        {v.map((id: string) => (
          <li key={id}>{nm[id] ?? id}</li>
        ))}
      </ol>
    );
  }
  return (
    <div class="rs-q">
      <h3>{q.title}</h3>
      {body}
    </div>
  );
}

function BrandSummary({ a, brands }: { a: Record<string, any>; brands: Brand[] }) {
  const wall: Record<string, { c?: string; h?: boolean; r?: string }> = a.brands || {};
  const groups = [...new Set(brands.map((b) => b.group))];
  const placed = brands.filter((b) => wall[b.id]?.c || wall[b.id]?.h);
  return (
    <section class="rs-room" style={{ '--room': '#14213d' } as any}>
      <h2 class="sv-h2">The brand wall</h2>
      <p class="sv-small">
        {brands.filter((b) => wall[b.id]?.c).length} of {brands.length} sorted · {brands.filter((b) => wall[b.id]?.h).length} hearts. Decoys are marked.
      </p>
      <div class="rs-tally">
        {Object.entries(CH).map(([id, [l, c]]) => (
          <div key={id} style={{ '--c': c } as any}>
            <b>{brands.filter((b) => wall[b.id]?.c === id).length}</b>
            <span>{l}</span>
          </div>
        ))}
      </div>
      {groups.map((g) => {
        const rows = placed.filter((b) => b.group === g);
        if (!rows.length) return null;
        return (
          <div class="rs-q" key={g}>
            <h3>{g}</h3>
            <table class="rs-table">
              <tbody>
                {rows.map((b) => {
                  const v = wall[b.id];
                  return (
                    <tr key={b.id}>
                      <td>
                        {b.name}
                        {b.decoy && <em class="rs-decoy" title={b.note}> decoy</em>}
                      </td>
                      <td>{v.c ? <span class="rs-tag" style={{ '--c': CH[v.c][1] } as any}>{CH[v.c][0]}</span> : '—'}</td>
                      <td>{v.h ? '♥' : ''}</td>
                      <td>{v.r || ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
    </section>
  );
}

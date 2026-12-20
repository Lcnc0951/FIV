// Ukesgjennomgang i PT-fanen: oppsummering, muskelvolum, belastning, ukeplan og PT-ens vurdering.
import { useEffect, useState } from 'react'
import { excusedDays } from '../engine/absence'
import { mondayOf } from '../engine/extras'
import { MUSCLE_LABEL, type Muscle } from '../engine/types'
import { mondayKey, weekReview, type ScheduleOption, type WeekReviewResult } from '../engine/review'
import { planWeek, RUN_INFO, WEEKDAYS_SHORT } from '../engine/week'
import { useCycle } from './Daily'
import { Formatted } from './Chat'
import { painLabel, usePainTrend } from './Mobility'
import { Card, Icon, Tag } from './kit'
import { useApp } from './state'

/* eslint-disable @typescript-eslint/no-explicit-any */
const short = (iso: string) => new Date(iso + 'T12:00').toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })
const one = (n?: number) => (n == null ? '–' : n.toFixed(1).replace('.', ','))

/** Hvilken uke som skal gjennomgås: søndag = denne uka, ellers forrige uke. */
export function reviewWeekStart(now = new Date()): Date {
  const m = mondayOf(now)
  if (now.getDay() !== 0) m.setDate(m.getDate() - 7)
  return m
}

export function useWeekReview(): WeekReviewResult | undefined {
  const { data, profile, program, pain } = useApp()
  const cycle = useCycle()
  const start = reviewWeekStart()
  const dates = data.workouts.map((w) => w.date).sort()
  // Ingen gjennomgang før brukeren har trent en hel uke
  if (!dates.length || new Date(dates[0]) >= new Date(start.getTime() + 7 * 864e5)) return undefined
  const days = planWeek(profile, program?.days.length ?? profile.daysPerWeek, start)
  return weekReview({
    program, days, workouts: data.workouts, checkins: data.checkins, skips: profile.skips,
    sickDays: excusedDays(profile.skips, profile.sick), painAreas: pain.areas, restingHR: profile.watch?.restingHR,
    weekStart: start, deload: cycle.week + 1 === cycle.length, sessionMinutes: profile.sessionMinutes,
  })
}

/** Liten påminnelse på Hjem når en ny gjennomgang er klar. */
export function ReviewReadyCard({ open }: { open: () => void }) {
  const { profile } = useApp()
  const r = useWeekReview()
  if (!r) return null
  const st = profile.weeklyReviews?.[r.weekStart]
  if (st?.seen || st?.applied) return null
  return (
    <Card onClick={open} className="review-ready">
      <div className="row between"><div><p className="eyebrow accent">Ukesgjennomgang klar</p><h3>{r.headline}</h3>
        <p className="muted small">{r.done} av {r.planned} økter · forslag til neste uke</p></div><Icon name="chevron" /></div>
    </Card>
  )
}

function ScheduleRow({ o, best, onUse }: { o: ScheduleOption; best: boolean; onUse: () => void }) {
  return (
    <div className={`sched${o.current ? ' current' : ''}`}>
      <div className="sched-days">
        {o.days.map((d, i) => (
          <span key={i} className={`sched-day k-${d.kind}`} title={d.run ? RUN_INFO[d.run].label : d.kind}>
            <b>{WEEKDAYS_SHORT[i]}</b>{d.kind === 'run' ? RUN_INFO[d.run!].short : d.kind === 'strength' ? 'Styrke' : '–'}
          </span>
        ))}
      </div>
      <div className="row between wrap gap-s">
        <span className="small"><strong>{o.label}</strong> {o.current && <Tag tone="plain">nå</Tag>} {best && !o.current && <Tag tone="good">anbefalt</Tag>}</span>
        {!o.current && <button className="btn small" onClick={onUse}>Bruk denne</button>}
      </div>
      {o.notes.length > 0 && <p className="muted small">{o.notes[0]}</p>}
    </div>
  )
}

export function WeeklyReviewCard() {
  const { profile, saveProfile } = useApp()
  const r = useWeekReview()
  const [allMuscles, setAllMuscles] = useState(false)
  const [allSched, setAllSched] = useState(false)
  const painTr = usePainTrend()
  const [sample, setSample] = useState<any>(undefined)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    const c = (window as any).claude
    if (!c?.use) { setSample(null); return }
    c.use('sample').then((s: any) => setSample(() => s ?? null), () => setSample(null))
  }, [])
  // Markér som sett når kortet vises
  useEffect(() => {
    if (r && !profile.weeklyReviews?.[r.weekStart]?.seen) {
      saveProfile({ ...profile, weeklyReviews: { ...profile.weeklyReviews, [r.weekStart]: { ...profile.weeklyReviews?.[r.weekStart], seen: true } } }, false)
    }
  }, [r?.weekStart]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return null
  const st = profile.weeklyReviews?.[r.weekStart] ?? {}
  const changes = r.muscles.filter((m) => m.change !== 0)
  const shown = allMuscles ? r.muscles : r.muscles.filter((m) => m.status !== 'ok' || m.change !== 0)
  const best = r.schedule[0]
  const limited = r.muscles.filter((m) => m.change === 0 && (m.why ?? '').includes('Ikke plass')).map((m) => MUSCLE_LABEL[m.muscle].toLowerCase())
  const nextMonday = mondayKey(new Date(new Date(r.weekStart + 'T12:00').getTime() + 7 * 864e5))

  const apply = async () => {
    const extraSets = Object.fromEntries(changes.map((m) => [m.muscle, m.change])) as Partial<Record<Muscle, number>>
    await saveProfile({
      ...profile, planAdjust: { from: nextMonday, factor: r.load.factor < 1 ? r.load.factor : 1, extraSets },
      weeklyReviews: { ...profile.weeklyReviews, [r.weekStart]: { ...st, seen: true, applied: true } },
    }, false)
  }
  const useSchedule = (o: ScheduleOption) => {
    const overrides = { ...(profile.weekOverrides ?? {}) }
    o.days.forEach((d, i) => { overrides[i] = d.kind === 'run' ? { kind: 'run', run: d.run } : { kind: d.kind } })
    saveProfile({ ...profile, weekOverrides: overrides }, false)
  }
  const askPT = async () => {
    if (!sample) return
    setBusy(true); setErr('')
    const facts = [
      `Uke ${r.weekStart}–${r.weekEnd}: ${r.done} av ${r.planned} økter (${r.strengthDone} styrke, ${r.runsDone} løp). Syk ${r.sickDays} dager, stått over ${r.skipped}.`,
      `Innsjekk snitt: søvn ${one(r.avgSleep)}/5, energi ${one(r.avgEnergy)}/5, røde dager ${r.redDays}. Løp snitt tungt ${one(r.avgRunRpe)}/10.`,
      `Kommentarer: ${r.notes.map((n) => `«${n.text}»${n.signal ? ` (${n.signal})` : ''}`).join('; ') || 'ingen'}.`,
      `Muskler (gjort / planlagt / mål harde sett): ${r.muscles.map((m) => `${m.label} ${m.done}/${m.planned}/${m.target}${m.change ? ` endring ${m.change > 0 ? '+' : ''}${m.change}` : ''}`).join('; ')}.`,
      `Motorens forslag: ${r.load.decision} (${r.load.reasons.join(' ')}). Ukeplan nå: ${r.schedule.find((o) => o.current)?.label ?? 'egen'}; best scoret: ${best?.label ?? '–'}.`,
      `Profil: ${profile.sex === 'male' ? 'mann' : 'kvinne'}, mål ${profile.goal}, kroppsform ${profile.physique}, økter ${profile.trainingStart}–${profile.trainingEnd}, plager: ${[...profile.limitations, ...(profile.mobility && !profile.mobility.resolved ? [profile.mobility.text] : [])].join(', ') || 'ingen'}.`,
    ].join('\n')
    const prompt = `Du er en erfaren personlig trener. Skriv en ukesgjennomgang på norsk bokmål (maks 250 ord) med korte overskrifter: **Uka di**, **Kroppen**, **Muskelbalanse**, **Neste uke**. Vurder om noe mangler for helkroppen (muskelgrupper som får for lite eller for mye), om mengden bør økes eller reduseres, og om løpedagene bør flyttes. Vær konkret med sett, dager og fart. Bygg på dataene, ikke finn på tall.\n\nDATA:\n${facts}`
    try {
      const { text } = await sample([{ role: 'user', content: prompt }], { modelTier: 'complex', cache: false })
      await saveProfile({ ...profile, weeklyReviews: { ...profile.weeklyReviews, [r.weekStart]: { ...st, seen: true, text } } }, false)
    } catch (e: any) { setErr(e?.code === 'rate_limited' ? 'Litt mange spørsmål nå. Prøv igjen om litt.' : 'Fikk ikke svar nå. Prøv igjen om litt.') }
    finally { setBusy(false) }
  }

  return (
    <Card className="review-card">
      <p className="eyebrow accent">Ukesgjennomgang · {short(r.weekStart)}–{short(r.weekEnd)}</p>
      <h2>{r.headline}</h2>
      <div className="hist-metrics">
        <div><b className="num">{r.done}/{r.planned}</b><span>økter</span></div>
        <div><b className="num">{r.strengthDone}</b><span>styrke</span></div>
        <div><b className="num">{r.runsDone}</b><span>løp</span></div>
        <div><b className="num">{one(r.avgSleep)}</b><span>søvn /5</span></div>
      </div>

      <h3>Kroppen</h3>
      <p className={`small load-${r.load.decision}`}><strong>{r.load.decision === 'increase' ? '↑ Øk litt' : r.load.decision === 'decrease' ? '↓ Reduser litt' : '→ Hold'}</strong> · {r.load.reasons.join(' ')}</p>
      {painTr && painTr.verdict !== 'for lite data' && (
        <p className={`small ${painTr.verdict === 'verre' ? 'bad' : painTr.verdict === 'bedre' ? 'good' : ''}`}>Smerte i {painLabel(profile.mobility)}: {painTr.verdict} ({String(painTr.prev7).replace('.', ',')} → {String(painTr.avg7).replace('.', ',')} i snitt). {painTr.advice}</p>
      )}
      {r.notes.length > 0 && <ul className="small">{r.notes.map((n) => <li key={n.text}>💬 {n.text}{n.signal === 'pain' ? ' (smerte)' : n.signal === 'tooHard' ? ' (tungt)' : n.signal === 'tooEasy' ? ' (lett)' : ''}</li>)}</ul>}

      <h3>Muskelbalanse</h3>
      <p className="muted small">Harde sett per uke: gjort / i programmet / mål.</p>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Muskel</th><th className="num">Gjort</th><th className="num">Plan</th><th className="num">Mål</th><th className="num">Neste uke</th></tr></thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.muscle} title={m.why}>
                <td>{MUSCLE_LABEL[m.muscle]}{m.why && m.change !== 0 && <div className="muted tiny">{m.why}</div>}</td>
                <td className="num">{one(m.done)}</td><td className="num">{one(m.planned)}</td><td className="num">{m.target}</td>
                <td className={`num ${m.change > 0 ? 'good' : m.change < 0 ? 'warn' : 'muted'}`}>{m.change > 0 ? `+${m.change} sett` : m.change < 0 ? `${m.change} sett` : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {limited.length > 0 && (
        <p className="adjust small"><Icon name="info" size={14} /> Under målet, men ikke plass i {profile.sessionMinutes}-minuttersøktene: <strong>{limited.join(', ')}</strong>. Vil du ta igjen dette, kan du forlenge øktene til 50 min (Profil) eller ta en kort ekstra styrkeøkt på 20 min i helgen.</p>
      )}
      {!shown.length && <p className="small good"><Icon name="check" size={14} /> Alle muskelgrupper får nok volum.</p>}
      <button className="link small" onClick={() => setAllMuscles(!allMuscles)}>{allMuscles ? 'Vis bare endringer' : 'Vis alle muskelgrupper'}</button>

      {(changes.length > 0 || r.load.factor < 1) && (
        st.applied
          ? <p className="adjust small"><Icon name="check" size={14} /> Endringene er tatt i bruk fra {short(nextMonday)}</p>
          : <button className="btn primary full" onClick={apply}>Bruk endringene fra {short(nextMonday)}</button>
      )}

      {r.schedule.length > 0 && (
        <>
          <h3>Ukeplan</h3>
          <p className="muted small">Vurdert etter restitusjon mellom harde økter og dagene du faktisk har løpt.</p>
          <div className="stack-s">{(allSched ? r.schedule : r.schedule.slice(0, 3)).map((o, i) => <ScheduleRow key={o.label} o={o} best={i === 0} onUse={() => useSchedule(o)} />)}</div>
          {r.schedule.length > 3 && <button className="link small" onClick={() => setAllSched(!allSched)}>{allSched ? 'Vis færre' : `Vis alle ${r.schedule.length} alternativer`}</button>}
        </>
      )}

      <h3>PT-ens vurdering</h3>
      {st.text ? <div className="bubble pt review-text"><Formatted text={st.text} /></div>
        : sample ? <button className="btn full" disabled={busy} onClick={askPT}>{busy ? 'PT-en ser gjennom uka …' : 'Få PT-ens vurdering av uka'}</button>
        : <p className="muted small">PT-ens skriftlige vurdering er tilgjengelig når appen åpnes i Claude.</p>}
      {st.text && sample && <button className="link small" disabled={busy} onClick={askPT}>{busy ? 'Oppdaterer …' : 'Lag ny vurdering'}</button>}
      {err && <p className="bad small">{err}</p>}
    </Card>
  )
}

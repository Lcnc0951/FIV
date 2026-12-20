// Kalender: alle måneder med treningsdager, og hvilke uker som ble fullført (alle ringer lukket).
import { useMemo, useState } from 'react'
import { excusedDays, SKIP_LABEL } from '../engine/absence'
import { mondayOf, weekRings } from '../engine/extras'
import { isoDay, sessions, type SessionSummary } from '../engine/history'
import { Card, Icon, Tag } from './kit'
import { useApp } from './state'
import { useWeek } from './Week'

const MONTH = (d: Date) => d.toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' })
/** Treningsuka er fullført når styrke- og løperingen er lukket (restitusjon telles ikke her). */
const trained = (wr: { rings: { pct: number; goal: number }[] }) => wr.rings[0].pct >= 1 && wr.rings[1].pct >= 1 && wr.rings[0].goal + wr.rings[1].goal > 0
const WD = ['Ma', 'Ti', 'On', 'To', 'Fr', 'Lø', 'Sø']

export function TrainingCalendar({ open }: { open: (key: string) => void }) {
  const { data, profile } = useApp()
  const { days: plan } = useWeek()
  const now = new Date()
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1))
  const [picked, setPicked] = useState<string | null>(isoDay(now))
  const all = useMemo(() => sessions(data.workouts), [data.workouts])
  const byDay = useMemo(() => {
    const m = new Map<string, SessionSummary[]>()
    for (const s of all) m.set(s.day, [...(m.get(s.day) ?? []), s])
    return m
  }, [all])
  const excused = excusedDays(profile.skips, profile.sick, now)
  const skips = new Map((profile.skips ?? []).map((s) => [s.date, s]))
  const first = all.length ? new Date(all[all.length - 1].date) : now
  const since = profile.cycleStart && new Date(profile.cycleStart) < first ? new Date(profile.cycleStart) : first

  // Ukene som vises: fra mandagen før månedens første dag til søndagen etter den siste
  const start = mondayOf(month)
  const end = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  const weeks: Date[] = []
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 7)) weeks.push(new Date(d))

  // Statistikk for hele perioden
  const totals = useMemo(() => {
    let full = 0, streak = 0, best = 0, counted = 0
    for (let w = mondayOf(since); w <= now; w.setDate(w.getDate() + 7)) {
      const wr = weekRings({ days: plan, workouts: data.workouts, checkins: data.checkins, weekStart: new Date(w), now, since, excused })
      if (!wr.complete) continue
      counted++
      if (wr.rings[0].goal + wr.rings[1].goal === 0) continue // syk hele uka: pause
      if (trained(wr)) { full++; streak++; best = Math.max(best, streak) } else streak = 0
    }
    return { full, counted, best, sessions: all.length, days: new Set(all.map((s) => s.day)).size }
  }, [plan, data.workouts, data.checkins, all]) // eslint-disable-line react-hooks/exhaustive-deps

  const pickedSessions = picked ? byDay.get(picked) ?? [] : []
  const canNext = new Date(month.getFullYear(), month.getMonth() + 1, 1) <= now
  const canPrev = new Date(month.getFullYear(), month.getMonth(), 0) >= new Date(since.getFullYear(), since.getMonth(), 1)

  return (
    <>
      <Card>
        <div className="hist-metrics">
          <div><b className="num">{totals.sessions}</b><span>økter totalt</span></div>
          <div><b className="num">{totals.days}</b><span>treningsdager</span></div>
          <div><b className="num">{totals.full}/{totals.counted}</b><span>uker fullført</span></div>
          <div><b className="num">{totals.best}</b><span>lengste rekke (uker)</span></div>
        </div>
      </Card>
      <Card className="cal-card">
        <div className="row between">
          <button className="icon-btn" disabled={!canPrev} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Forrige måned"><Icon name="back" /></button>
          <h3 className="cap">{MONTH(month)}</h3>
          <button className="icon-btn flip" disabled={!canNext} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Neste måned"><Icon name="back" /></button>
        </div>
        <div className="cal-grid">
          {WD.map((w) => <span key={w} className="cal-head">{w}</span>)}
          <span className="cal-head" title="Uka fullført">Uke</span>
          {weeks.map((w) => {
            const wr = w <= now ? weekRings({ days: plan, workouts: data.workouts, checkins: data.checkins, weekStart: w, now, since, excused }) : undefined
            const cells = [0, 1, 2, 3, 4, 5, 6].map((i) => { const d = new Date(w); d.setDate(d.getDate() + i); return d })
            return [
              ...cells.map((d) => {
                const key = isoDay(d)
                const ss = byDay.get(key) ?? []
                const other = d.getMonth() !== month.getMonth()
                const future = d > now
                const kinds = [...new Set(ss.map((s) => s.kind))]
                const sick = excused.has(key), skip = skips.get(key)
                return (
                  <button key={key} className={`cal-day${other ? ' other' : ''}${future ? ' future' : ''}${key === isoDay(now) ? ' today' : ''}${picked === key ? ' on' : ''}${ss.length ? ' done' : ''}`}
                    disabled={future} onClick={() => setPicked(key)} aria-label={`${d.getDate()}. ${ss.length ? ss.map((s) => s.title).join(', ') : sick ? 'syk' : skip ? 'stått over' : 'ingen økt'}`}>
                    <span className="cal-num">{d.getDate()}</span>
                    <span className="cal-dots">
                      {kinds.map((k) => <i key={k} className={`cal-dot ${k}`} />)}
                      {!ss.length && sick && <i className="cal-dot sick" />}
                      {!ss.length && !sick && skip && <i className="cal-dot skip" />}
                    </span>
                  </button>
                )
              }),
              <span key={'w' + isoDay(w)} className={`cal-week${wr && wr.complete && trained(wr) ? ' full' : ''}`} title={wr ? `${wr.rings.map((r) => `${r.label} ${r.done}/${r.goal}`).join(', ')}` : ''}>
                {!wr || wr.rings[0].goal + wr.rings[1].goal === 0 ? '' : wr.complete ? (trained(wr) ? '✓' : `${wr.rings[0].done + wr.rings[1].done}/${wr.rings[0].goal + wr.rings[1].goal}`) : '…'}
              </span>,
            ]
          })}
        </div>
        <div className="cal-legend small muted">
          <span><i className="cal-dot strength" /> Styrke</span><span><i className="cal-dot run" /> Løp</span>
          <span><i className="cal-dot sick" /> Syk</span><span><i className="cal-dot skip" /> Stått over</span><span><b className="good">✓</b> Uka fullført</span>
        </div>
      </Card>
      {picked && (
        <Card>
          <h3 className="cap">{new Date(picked + 'T12:00').toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
          {pickedSessions.length ? pickedSessions.map((s) => (
            <button key={s.key} className="hist-session" onClick={() => open(s.key)}>
              <span className={`hist-dot ${s.kind}`} />
              <span className="grow"><span className="small strong">{s.title}</span>{s.records.length > 0 && <> <Tag tone="good">🏆 rekord</Tag></>}<br />
                <span className="small muted">{s.kind === 'run' && s.run ? [s.run.reps && s.run.type !== 'tempo20' ? `${s.run.reps} drag` : '', s.run.minutes ? `${s.run.minutes} min` : '', s.run.avgHR ? `puls ${s.run.avgHR}` : '', `føltes ${s.run.rpe}/10`].filter(Boolean).join(' · ') : `${s.exercises?.length ?? 0} øvelser · ${s.sets} sett${s.minutes ? ` · ${s.minutes} min` : ''}`}</span>
                {s.note && <><br /><span className="small">💬 {s.note}</span></>}</span>
              <Icon name="chevron" size={16} />
            </button>
          )) : <p className="small muted">{excused.has(picked) ? 'Syk eller skadet.' : skips.get(picked) ? `Sto over: ${SKIP_LABEL[skips.get(picked)!.reason].toLowerCase()}${skips.get(picked)!.note ? ` – ${skips.get(picked)!.note}` : ''}` : 'Ingen økt denne dagen.'}</p>}
        </Card>
      )}
    </>
  )
}

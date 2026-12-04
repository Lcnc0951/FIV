// Ukesgjennomgang: hva ble gjort, hvordan kroppen svarte, muskelvolum mot mål,
// forslag om å øke/holde/redusere og hvilke dager løpeøktene bør ligge.
import type { SkipEntry } from './absence'
import { readiness, sleepFromScore, type Checkin } from './daily'
import { mondayOf } from './extras'
import type { TrainingProgram, WorkoutDay } from './generator'
import { exercise } from './library'
import { readNote } from './notes'
import { MUSCLE_LABEL, MUSCLES, type Limitation, type Muscle, type WorkoutEntry } from './types'
import { RUN_INFO, type DayKind, type DayPlan, type RunType, WEEKDAYS } from './week'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export interface MuscleStatus { muscle: Muscle; label: string; done: number; planned: number; target: number; status: 'under' | 'ok' | 'over'; change: number; why?: string }
export type LoadDecision = 'increase' | 'hold' | 'decrease'
export interface ScheduleOption { runDays: number[]; label: string; score: number; notes: string[]; current: boolean; days: { kind: DayKind; run?: RunType }[] }
export interface WeekReviewResult {
  weekStart: string; weekEnd: string
  planned: number; done: number; strengthDone: number; runsDone: number; completion: number
  avgSleep?: number; avgEnergy?: number; avgRunRpe?: number; redDays: number; sickDays: number; skipped: number
  notes: { text: string; signal?: string }[]; painNotes: number; hardNotes: number; easyNotes: number
  muscles: MuscleStatus[]
  load: { decision: LoadDecision; factor: number; reasons: string[] }
  schedule: ScheduleOption[]
  headline: string
}

const SHOULDER_MUSCLES: Muscle[] = ['sideDelts', 'chest', 'triceps']
const PAIN_MUSCLES: Record<Limitation, Muscle[]> = { shoulder: SHOULDER_MUSCLES, knee: ['quads'], lowerBack: ['hamstrings', 'glutes'] }

/** Harde sett per muskel fra loggen (primær = 1, sekundær = 0,5), som i programmet. */
export function loggedSets(workouts: WorkoutEntry[]): Record<Muscle, number> {
  const v = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>
  for (const w of workouts) {
    const e = exercise(w.exerciseId)
    if (!e || w.run) continue
    v[e.primary] += w.sets.length
    for (const s of e.secondary) v[s] += w.sets.length * 0.5
  }
  return v
}

/** Scorer en ukeplan: harde dager tett på hverandre og styrke dagen etter hverandre trekker ned. */
function scoreLayout(kinds: { kind: DayKind; run?: RunType }[], habit: number[]): { score: number; notes: string[] } {
  let score = 0
  const notes: string[] = []
  const isHard = (k?: { kind: DayKind; run?: RunType }) => !!k && k.kind === 'run' && !!k.run && RUN_INFO[k.run].hard
  for (let i = 0; i < 4; i++) {
    const a = kinds[i], b = kinds[i + 1]
    if (a.kind === 'strength' && b.kind === 'strength') { score += 2; notes.push(`Styrke ${WEEKDAYS[i].toLowerCase()} og ${WEEKDAYS[i + 1].toLowerCase()} rett etter hverandre: litt mindre restitusjon for beina.`) }
    if (isHard(a) && isHard(b)) { score += 3; notes.push('To harde løpeøkter på rad.') }
    if (a.kind === 'strength' && isHard(b)) score += 1 // tunge bein dagen før intervaller
    if (isHard(a) && b.kind === 'strength') score += 0.5
    if (a.kind === 'strength' && b.kind === 'run' && !isHard(b)) score += 0.3
  }
  for (let i = 0; i < 5; i++) if (kinds[i].kind === 'run') score -= Math.min(2, habit[i]) * 0.6 // dager du faktisk har løpt
  return { score: Math.round(score * 10) / 10, notes }
}

/** Mulige plasseringer av to løpeøkter man–fre, med styrke på resten. */
export function scheduleOptions(days: DayPlan[], recentWorkouts: WorkoutEntry[]): ScheduleOption[] {
  const runs = days.filter((d) => d.weekday < 5 && d.kind === 'run' && d.run)
  const strengthCount = days.filter((d) => d.weekday < 5 && d.kind === 'strength').length
  if (runs.length !== 2 || strengthCount + 2 > 5) return []
  const order = [...runs].sort((a, b) => Number(RUN_INFO[b.run!].hard) - Number(RUN_INFO[a.run!].hard)).map((r) => r.run!)
  const habit = [0, 0, 0, 0, 0, 0, 0]
  for (const w of recentWorkouts) if (w.run) { const wd = (new Date(w.date).getDay() + 6) % 7; habit[wd]++ }
  const current = runs.map((r) => r.weekday).sort((a, b) => a - b)
  const combos: number[][] = [[1, 3], [0, 2], [2, 4], [0, 3], [1, 4]]
  return combos.map((runDays) => {
    const kinds: { kind: DayKind; run?: RunType }[] = [0, 1, 2, 3, 4].map(() => ({ kind: 'rest' as DayKind }))
    // Hard økt på den første løpedagen, moderat på den andre
    runDays.forEach((d, i) => { kinds[d] = { kind: 'run', run: order[i] } })
    let left = strengthCount
    for (let i = 0; i < 5 && left > 0; i++) if (kinds[i].kind === 'rest') { kinds[i] = { kind: 'strength' }; left-- }
    const { score, notes } = scoreLayout(kinds, habit)
    const label = runDays.map((d) => WEEKDAYS[d].toLowerCase()).join(' og ')
    return { runDays, label: `Løp ${label}`, score, notes, current: runDays.join() === current.join(), days: kinds }
  }).sort((a, b) => a.score - b.score || Number(b.current) - Number(a.current))
}

export function weekReview(input: {
  program?: TrainingProgram; days: DayPlan[]; workouts: WorkoutEntry[]; checkins: Checkin[]; skips?: SkipEntry[]
  sickDays?: Set<string>; painAreas?: Limitation[]; restingHR?: number; weekStart: Date; deload?: boolean; sessionMinutes: number
}): WeekReviewResult {
  const start = mondayOf(input.weekStart)
  const end = new Date(start); end.setDate(end.getDate() + 7)
  const inWeek = (d: string) => { const t = new Date(d); return t >= start && t < end }
  const wk = input.workouts.filter((w) => inWeek(w.date))
  const keyOf = (d: Date) => iso(d)
  const dayKeys = [0, 1, 2, 3, 4, 5, 6].map((i) => { const d = new Date(start); d.setDate(d.getDate() + i); return keyOf(d) })
  const sickDays = dayKeys.filter((k) => input.sickDays?.has(k)).length
  const planned = input.days.filter((d) => (d.kind === 'strength' || d.kind === 'run') && !input.sickDays?.has(dayKeys[d.weekday])).length
  const strengthDays = new Set(wk.filter((w) => !w.run).map((w) => w.date.slice(0, 10)))
  const runs = wk.filter((w) => w.run)
  const done = strengthDays.size + runs.length
  const completion = planned ? Math.min(1, done / planned) : 1
  const cks = input.checkins.filter((c) => dayKeys.includes(c.date))
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined)
  const avgSleep = avg(cks.map((c) => (c.sleepScore != null ? sleepFromScore(c.sleepScore) : c.sleep)))
  const avgEnergy = avg(cks.map((c) => c.energy))
  const redDays = cks.filter((c) => readiness(c, input.restingHR).level === 'red').length
  const avgRunRpe = avg(runs.map((r) => r.run!.rpe))
  const skips = (input.skips ?? []).filter((s) => dayKeys.includes(s.date))
  const noteTexts = [...new Set(wk.flatMap((w) => (w.note ? [w.note] : [])).concat(skips.flatMap((s) => (s.note ? [s.note] : []))))]
  const notes = noteTexts.map((t) => ({ text: t, signal: readNote(t)?.signal }))
  const painNotes = notes.filter((n) => n.signal === 'pain').length
  const hardNotes = notes.filter((n) => n.signal === 'tooHard').length + skips.filter((s) => s.reason === 'tired').length
  const easyNotes = notes.filter((n) => n.signal === 'tooEasy').length

  // Belastning: øke, holde eller redusere
  const reasons: string[] = []
  let decision: LoadDecision = 'hold'
  const down = [
    redDays >= 2 && `${redDays} dager med rød dagsform`,
    avgSleep != null && avgSleep < 2.6 && 'lite eller dårlig søvn',
    hardNotes >= 2 && 'flere økter føltes for tunge',
    avgRunRpe != null && avgRunRpe >= 8.7 && 'løpeøktene ligger nær maks',
    painNotes > 0 && 'smerter nevnt i kommentarene',
  ].filter(Boolean) as string[]
  const up = completion >= 0.85 && !down.length && (avgRunRpe == null || avgRunRpe <= 7.5) && (avgEnergy == null || avgEnergy >= 3.3) && !input.deload
  if (sickDays >= 3) { decision = 'hold'; reasons.push('Du var syk deler av uka. Vi holder mengden og trapper rolig opp.') }
  else if (down.length >= 2 || (down.length && completion < 0.6)) { decision = 'decrease'; reasons.push(`Kroppen trenger litt mer hvile: ${down.join(', ')}.`) }
  else if (up) { decision = 'increase'; reasons.push(`Du gjennomførte ${Math.round(completion * 100)} % av øktene${avgRunRpe ? `, løpingen føltes ${avgRunRpe.toFixed(1).replace('.', ',')}/10 i snitt` : ''}${easyNotes ? ' og noen økter føltes lette' : ''}. Klar for litt mer.`) }
  else {
    if (down.length) reasons.push(`Hold samme mengde: ${down.join(', ')}.`)
    else if (completion < 0.85) reasons.push(`Du gjennomførte ${done} av ${planned} økter. Samme plan neste uke, målet er å få med alle.`)
    else reasons.push('Passe belastning. Samme mengde, med progresjon i vekter og fart.')
  }
  if (input.deload) reasons.push('Neste uke er lett uke i treningsperioden.')
  const factor = decision === 'increase' ? 1.1 : decision === 'decrease' ? 0.85 : 1

  // Muskler: planlagt volum i programmet og faktisk gjort, mot målet
  const logged = loggedSets(wk)
  const blocked = new Set((input.painAreas ?? []).flatMap((a) => PAIN_MUSCLES[a]))
  const prog = input.program
  // Planlagt volum regnes fra dagene slik de er nå (inkludert tidligere justeringer)
  const planSets = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>
  for (const d of prog?.days ?? []) for (const x of d.exercises) {
    const e = exercise(x.exerciseId); if (!e) continue
    planSets[e.primary] += x.sets; for (const sm of e.secondary) planSets[sm] += x.sets * 0.5
  }
  const muscles: MuscleStatus[] = MUSCLES.map((m) => {
    const target = prog?.targetSets[m] ?? 10
    const plannedSets = planSets[m] ?? 0
    const d = Math.round(logged[m] * 10) / 10
    let status: MuscleStatus['status'] = 'ok', change = 0, why: string | undefined
    if (plannedSets < target * 0.8) {
      status = 'under'
      if (blocked.has(m)) why = 'Holdes igjen på grunn av plager.'
      else if (decision !== 'decrease') { change = plannedSets < target * 0.6 ? 2 : 1; why = `Programmet gir ${Math.round(plannedSets)} av ${target} sett.` }
    } else if (plannedSets > target * 1.3 && target > 0) {
      status = 'over'; change = decision === 'increase' ? 0 : -1; why = 'Mer enn nok. Tiden brukes bedre på andre muskler.'
    }
    if (decision === 'decrease' && status !== 'over') change = Math.min(change, 0)
    return { muscle: m, label: MUSCLE_LABEL[m], done: d, planned: Math.round(plannedSets * 10) / 10, target, status, change, why }
  })
  // Tidsbudsjett (06:10–06:50): maks fire ekstra sett i uka
  let budget = input.sessionMinutes <= 45 ? 3 : 5
  for (const m of [...muscles].sort((a, b) => b.change - a.change)) {
    if (m.change > 0) {
      const c = Math.min(m.change, budget); budget -= c
      if (c === 0) m.why = `${m.why} Ikke plass i ${input.sessionMinutes}-minuttersøktene nå, andre muskler prioriteres.`
      m.change = c
    }
  }
  // Økning uten muskler under målet: ett ekstra sett på de to med lavest dekning
  if (decision === 'increase' && !muscles.some((m) => m.change > 0)) {
    const pick = muscles.filter((m) => !blocked.has(m.muscle) && m.status !== 'over' && m.target > 0)
      .sort((a, b) => a.planned / a.target - b.planned / b.target).slice(0, 2)
    for (const m of pick) { m.change = 1; m.why = 'Litt mer volum der dekningen er lavest.' }
  }

  const schedule = scheduleOptions(input.days, input.workouts.filter((w) => new Date(w.date) >= new Date(start.getTime() - 14 * 864e5) && new Date(w.date) < end))
  const headline = decision === 'increase' ? 'Sterk uke! Vi øker litt.' : decision === 'decrease' ? 'Kroppen trenger litt luft. Vi roer ned.' : completion >= 0.85 ? 'God uke. Vi holder kursen.' : 'Ny uke, nye muligheter.'
  return {
    weekStart: iso(start), weekEnd: iso(new Date(end.getTime() - 864e5)), planned, done, strengthDone: strengthDays.size, runsDone: runs.length, completion,
    avgSleep, avgEnergy, avgRunRpe, redDays, sickDays, skipped: skips.length, notes, painNotes, hardNotes, easyNotes,
    muscles, load: { decision, factor, reasons }, schedule, headline,
  }
}

export interface PlanAdjust { from: string; factor: number; extraSets: Partial<Record<Muscle, number>> }

/** Bruker ukesgjennomgangens justering på programmet (uten å endre det lagrede programmet). */
export function applyPlanAdjust(program: TrainingProgram | undefined, adj?: PlanAdjust, now = new Date()): TrainingProgram | undefined {
  if (!program || !adj || iso(now) < adj.from) return program
  const days: WorkoutDay[] = program.days.map((d) => ({ ...d, exercises: d.exercises.map((x) => ({ ...x })) }))
  // Ekstra sett: ett per øvelse, fordelt på dagene
  for (const [m, n] of Object.entries(adj.extraSets) as [Muscle, number][]) {
    let left = n
    for (let round = 0; round < 2 && left > 0; round++) {
      for (const d of days) {
        if (left <= 0) break
        const x = d.exercises.find((p) => exercise(p.exerciseId)?.primary === m && !(p.note ?? '').includes('+1 sett'))
        if (x) { x.sets += 1; x.note = `+1 sett etter ukesgjennomgangen. ${x.note ?? ''}`.trim(); left-- }
      }
    }
    if (n < 0) {
      for (const d of days) {
        const x = d.exercises.find((p) => exercise(p.exerciseId)?.primary === m && p.sets > 2)
        if (x) { x.sets -= 1; break }
      }
    }
  }
  if (adj.factor < 1) for (const d of days) for (const x of d.exercises) x.sets = Math.max(1, Math.round(x.sets * adj.factor))
  return { ...program, days }
}

export const mondayKey = (d = new Date()) => iso(mondayOf(d))

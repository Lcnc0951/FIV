import { describe, expect, it } from 'vitest'
import { analyzeBody } from './analyzer'
import { generateProgram } from './generator'
import { PRESETS } from './presets'
import { applyPlanAdjust, scheduleOptions, weekReview } from './review'
import type { ProfileData, WorkoutEntry } from './types'
import type { DayPlan } from './week'

const pd: ProfileData = { sex: 'male', age: 45, heightCm: 180, weightKg: 86, goal: 'buildMuscle', experience: 'intermediate', daysPerWeek: 3,
  sessionMinutes: 40, location: PRESETS.gym(), limitations: [], physique: 'balanced', postureGoals: [] }
const program = generateProgram(pd, analyzeBody(pd))
const days = ([['strength'], ['run', 'intervals4x4'], ['strength'], ['run', 'tempo20'], ['strength'], ['rest'], ['rest']] as const)
  .map(([kind, run], weekday) => ({ weekday, kind, run })) as unknown as DayPlan[]
const monday = new Date('2026-11-23T00:00:00')
const at = (wd: number) => { const d = new Date(monday); d.setDate(d.getDate() + wd); d.setHours(6, 40); return d.toISOString() }
const fullWeek = (rpe: number, note?: string): WorkoutEntry[] => [
  ...[0, 2, 4].flatMap((wd) => program.days[[0, 2, 4].indexOf(wd)].exercises.map((x) => ({ id: x.id + wd, date: at(wd), dayName: 'A', exerciseId: x.exerciseId, sets: Array.from({ length: x.sets }, () => ({ weightKg: 20, reps: 10, rir: 2 })) }))),
  { id: 'r1', date: at(1), dayName: '4×4', exerciseId: 'run', sets: [], run: { type: 'intervals4x4', rpe } , note },
  { id: 'r2', date: at(3), dayName: 'T', exerciseId: 'run', sets: [], run: { type: 'tempo20', rpe } },
] as WorkoutEntry[]
const ck = (sleep: number, energy: number) => [0, 1, 2, 3, 4].map((i) => ({ date: at(i).slice(0, 10), sleep, soreness: 3, energy }))

describe('ukesgjennomgang', () => {
  it('god uke gir økning og ekstra sett innenfor tidsbudsjettet', () => {
    const r = weekReview({ program, days, workouts: fullWeek(7), checkins: ck(4, 4), weekStart: monday, sessionMinutes: 40 })
    expect(r.done).toBe(5); expect(r.planned).toBe(5)
    expect(r.load.decision).toBe('increase')
    const extra = r.muscles.reduce((n, m) => n + Math.max(0, m.change), 0)
    expect(extra).toBeGreaterThan(0); expect(extra).toBeLessThanOrEqual(3)
  })
  it('tung uke med dårlig søvn gir reduksjon og ingen ekstra sett', () => {
    const r = weekReview({ program, days, workouts: fullWeek(9, 'helt sprengt, klarte ikke siste drag'), checkins: ck(2, 2), weekStart: monday, sessionMinutes: 40 })
    expect(r.load.decision).toBe('decrease'); expect(r.load.factor).toBeLessThan(1)
    expect(r.muscles.every((m) => m.change <= 0)).toBe(true)
  })
  it('plager holder igjen skuldermuskler', () => {
    const r = weekReview({ program, days, workouts: fullWeek(7), checkins: ck(4, 4), weekStart: monday, sessionMinutes: 40, painAreas: ['shoulder'] })
    expect(r.muscles.find((m) => m.muscle === 'sideDelts')!.change).toBe(0)
  })
  it('ukeplanvalg og vaner', () => {
    const opts = scheduleOptions(days, [])
    expect(opts.find((o) => o.current)!.runDays).toEqual([1, 3])
    expect(opts[0].current).toBe(true) // tir/tor scorer best uten vaner
    const wedFri = [2, 4, 2, 4, 2, 4].map((wd, i) => ({ id: 'h' + i, date: new Date(new Date(at(wd)).getTime() - (i % 3) * 7 * 864e5).toISOString(), dayName: 'x', exerciseId: 'run', sets: [], run: { type: 'tempo20', rpe: 7 } })) as WorkoutEntry[]
    const withHabit = scheduleOptions(days, wedFri)
    expect(withHabit[0].runDays).toEqual([2, 4])
    expect(withHabit[0].days.filter((d) => d.kind === 'strength')).toHaveLength(3)
  })
  it('justeringen legges på programmet fra valgt dato', () => {
    const adj = { from: '2026-11-30', factor: 1, extraSets: { biceps: 1 } }
    const before = program.days.flatMap((d) => d.exercises).reduce((n, x) => n + x.sets, 0)
    expect(applyPlanAdjust(program, adj, new Date('2026-11-29T12:00'))).toBe(program)
    const after = applyPlanAdjust(program, adj, new Date('2026-12-01T12:00'))!.days.flatMap((d) => d.exercises).reduce((n, x) => n + x.sets, 0)
    expect(after).toBe(before + 1)
  })
})

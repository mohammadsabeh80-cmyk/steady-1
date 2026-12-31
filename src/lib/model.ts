export type Sex = 'boy' | 'girl'
export type DomainId = 'sleep' | 'food' | 'toilet' | 'meltdown' | 'harm' | 'comm' | 'sensory' | 'meds' | 'safety'

export interface Med { id: string; name: string; dose: string; times: string[]; active: boolean }
export type GoalArea = 'Speech' | 'Behaviour' | 'Occupational'
export interface Goal { id: string; area: GoalArea; text: string; active: boolean }

export interface Child {
  id: string; name: string; dob: string; sex: Sex
  toiletTrained: boolean
  foods: string[]
  meds: Med[]
  goals: Goal[]
  baselineFrom?: string; baselineTo?: string
  sample?: boolean
}

export interface Sleep { bed?: string; asleep?: string; wake?: string; wakings?: number; snoring?: boolean; pauses?: boolean }
export type Amount = 'none' | 'little' | 'half' | 'most'
export interface Food {
  meals?: Partial<Record<'breakfast' | 'lunch' | 'dinner' | 'snacks', Amount>>
  accepted?: string[]; refused?: string[]; fluids?: number
  choking?: boolean; pica?: boolean; picaWhat?: string
}
export interface Toilet { count?: number; bristol?: number; pain?: boolean; blood?: boolean; soiling?: boolean }
export interface Comm { initiations?: number; requests?: number; modes?: string[]; lost?: boolean; lostWhat?: string }
export interface Sensory { triggers?: string[]; none?: boolean; disrupted?: boolean; more?: boolean; note?: string }
export type DoseState = 'given' | 'missed'
export interface Meds { doses?: Record<string, DoseState>; drowsy?: boolean; restless?: boolean; movements?: boolean; other?: string }

export interface DayLog {
  id: string; childId: string; date: string
  sleep?: Sleep; food?: Food; toilet?: Toilet; comm?: Comm; sensory?: Sensory; meds?: Meds
  /** "None today" confirmations, so that a quiet day differs from an unrecorded one. */
  noMeltdown?: boolean; noHarm?: boolean; noSafety?: boolean
  note?: string
}

interface EvBase { id: string; childId: string; date: string; time: string; note?: string }
export interface MeltdownEv extends EvBase {
  kind: 'meltdown'; minutes?: number; intensity?: number
  before?: string[]; beforeNote?: string; behavior?: string[]; behaviorNote?: string; after?: string[]; afterNote?: string
}
export interface HarmEv extends EvBase {
  kind: 'harm'; target?: 'self' | 'others'; form?: string[]; site?: string[]; before?: string; injury?: boolean; sudden?: boolean
}
export interface SafetyEv extends EvBase {
  kind: 'safety'; unsupervised?: boolean; where?: string; minutes?: number
}
export type Ev = MeltdownEv | HarmEv | SafetyEv
export type EvKind = Ev['kind']

export type Rating = 'better' | 'same' | 'worse'
export type WeekDomain = 'social' | 'independence' | 'flexibility' | 'mood' | 'school' | 'caregiver'
export type Help = 'independent' | 'prompt' | 'physical'
export interface WeekReview {
  id: string; childId: string; week: string; done?: boolean
  ratings: Partial<Record<WeekDomain, Rating>>
  notes: Partial<Record<WeekDomain | 'behavior', string>>
  goals: Record<string, { pct?: number; help?: Help }>
  schoolDays?: number; schoolRefusal?: boolean; bullying?: boolean; schoolFear?: boolean
  careStress?: number; careSleep?: number; careSupport?: boolean; careHelpless?: boolean
}

export type Condition = 'adhd' | 'anxiety' | 'depression' | 'epilepsy' | 'gut' | 'sleep'
export type Check = 'ok' | 'due' | 'concern'
export interface MonthReview {
  id: string; childId: string; month: string; done?: boolean
  measuredOn?: string; weight?: number; height?: number
  applied?: 'yes' | 'partly' | 'no'; verdict?: Rating; planNote?: string
  conditions: Partial<Record<Condition, 'no' | 'stable' | 'new'>>; regression?: boolean
  medBenefit?: 'clear' | 'unclear' | 'none'; medHarm?: 'none' | 'mild' | 'significant'; medReduce?: boolean
  physical: Partial<Record<'teeth' | 'hearing' | 'vision' | 'pain', Check>>; unexplained?: boolean
  selective?: boolean; pallor?: boolean; fatigue?: boolean
  famStress?: number; siblings?: boolean; referral?: boolean; exhausted?: boolean
  note?: string
}

export type ScaleType = 'abci' | 'srs2' | 'vineland3' | 'cshq'
export interface ScaleEntry { id: string; childId: string; type: ScaleType; date: string; score: number; by?: string }

export interface Settings {
  id: 'settings'; activeChild?: string
  weekStart: number; latencyMin: number; latencyHigh: number; wakings: number; bowelDays: number; risePct: number; dropPct: number
  remindAt: string; lastBackup?: string; timer?: { childId: string; start: number }
}
export const defaultSettings: Settings = {
  id: 'settings', weekStart: 0, latencyMin: 30, latencyHigh: 60, wakings: 3, bowelDays: 3, risePct: 25, dropPct: 40, remindAt: '20:30',
}

/** Everything known about one child. All analysis functions are pure functions of this. */
export interface View {
  child: Child
  days: Map<string, DayLog>
  events: Ev[]
  weeks: Map<string, WeekReview>
  months: Map<string, MonthReview>
  scales: ScaleEntry[]
  settings: Settings
}

export const uid = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`

export const DOMAINS: { id: DomainId; name: string; hint: string }[] = [
  { id: 'sleep', name: 'Sleep', hint: "Last night's times and wakings" },
  { id: 'food', name: 'Food and drink', hint: 'Meals, accepted foods, fluids' },
  { id: 'toilet', name: 'Toilet', hint: 'Bowel movements and consistency' },
  { id: 'meltdown', name: 'Meltdowns', hint: 'What came before, during and after' },
  { id: 'harm', name: 'Self-injury or aggression', hint: 'Form, place on body, situation' },
  { id: 'comm', name: 'Communication', hint: 'Initiations and requests' },
  { id: 'sensory', name: 'Sensory response', hint: 'Sound, light, touch triggers' },
  { id: 'meds', name: 'Medicines', hint: 'Doses and side effects' },
  { id: 'safety', name: 'Safety', hint: 'Running off or wandering' },
]
export const domainName = (id: DomainId) => DOMAINS.find((d) => d.id === id)!.name

export const NO_TRIGGER = 'No clear trigger'
export const BEFORE = ['Change of activity', 'Told no', 'Asked to do something', 'Waiting', 'Noise or crowd', 'Routine changed', 'Tired or hungry', NO_TRIGGER]
export const BEHAVIOR = ['Crying', 'Screaming', 'Dropped to floor', 'Throwing', 'Hitting', 'Ran away', 'Shut down']
export const AFTER = ['Given space', 'Comforted', 'Quiet place', 'Demand removed', 'Given the item', 'Redirected']
export const HARM_FORMS = ['Head banging', 'Biting', 'Hitting', 'Scratching', 'Hair pulling', 'Kicking', 'Pinching']
export const HARM_SITES = ['Head', 'Face', 'Hand', 'Arm', 'Leg', 'Trunk']
export const COMM_MODES = ['Speech', 'Gesture or sign', 'AAC']
export const TRIGGERS = ['Sound', 'Light', 'Touch', 'Smell', 'Taste or texture', 'Movement', 'Crowds']
export const BRISTOL = ['Separate hard lumps', 'Lumpy sausage', 'Sausage with cracks', 'Smooth and soft', 'Soft blobs', 'Mushy pieces', 'Watery']

export const WEEK_DOMAINS: { id: WeekDomain; name: string; look: string; better: string; worse: string }[] = [
  { id: 'social', name: 'Social interaction', look: 'Joint attention, play, starting contact', better: 'More spontaneous initiations', worse: 'New withdrawal' },
  { id: 'independence', name: 'Independence', look: 'Dressing, hygiene, eating', better: 'More steps done alone', worse: 'Relying more on help' },
  { id: 'flexibility', name: 'Flexibility', look: 'Accepting changes to routine', better: 'Calmer moves between activities', worse: 'Rituals take longer' },
  { id: 'mood', name: 'Mood and anxiety', look: 'Agitation, crying, loss of interest', better: 'Enjoys favourite activities', worse: 'Low, anxious or agitated' },
  { id: 'school', name: 'School', look: 'Attendance, participation, bullying', better: 'Steady participation', worse: 'Refusing or fearful' },
  { id: 'caregiver', name: 'You, the caregiver', look: 'Your sleep, stress and support', better: 'Coping', worse: 'Exhausted or helpless' },
]
export const HELP: Record<Help, string> = { independent: 'Alone', prompt: 'With prompts', physical: 'Hands-on help' }
export const CONDITIONS: Record<Condition, string> = { adhd: 'ADHD', anxiety: 'Anxiety', depression: 'Depression', epilepsy: 'Epilepsy', gut: 'Digestive problems', sleep: 'Sleep disorder' }
export const PHYSICAL = { teeth: 'Teeth', hearing: 'Hearing', vision: 'Vision', pain: 'Sources of pain' } as const

export const SCALES: { id: ScaleType; name: string; about: string; from: number; to: number; min: number; max: number; higher: 'worse' | 'better' }[] = [
  { id: 'abci', name: 'ABC-Irritability', about: 'Aberrant Behavior Checklist, irritability subscale', from: 3, to: 6, min: 0, max: 45, higher: 'worse' },
  { id: 'srs2', name: 'SRS-2', about: 'Social Responsiveness Scale, total T-score', from: 3, to: 6, min: 30, max: 120, higher: 'worse' },
  { id: 'vineland3', name: 'Vineland-3', about: 'Adaptive Behavior Composite', from: 6, to: 12, min: 20, max: 160, higher: 'better' },
  { id: 'cshq', name: 'CSHQ', about: "Children's Sleep Habits Questionnaire, total", from: 3, to: 6, min: 33, max: 99, higher: 'worse' },
]

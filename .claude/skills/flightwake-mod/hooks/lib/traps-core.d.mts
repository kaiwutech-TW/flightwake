/** Types for traps-core.mjs (the shared TRAPS core: mod, CLI and the plain trap-check hook). */

export type Confidence = 'confirmed' | 'probable' | 'suspected' | 'unknown'

/** A flow or block value read from frontmatter: scalars stay strings. */
export type FieldValue = string | FieldValue[] | { [key: string]: FieldValue }

/** Who did something and when (OKF §5.2). `by` is an actor: `<tool>/<model>`, or `<scheme>:<id>` such as `human:<id>`. */
export type TrapEvent = { by: string; at: string }

export type TrustTier = 'unverified' | 'machine-confirmed' | 'human-reviewed'

export type TrapEntry = {
  name: string
  /** `stable` reads as active and `deprecated` as superseded; any other word is kept as written and is not current. */
  status: 'active' | 'superseded' | 'draft' | string
  confidence: Confidence
  type: string
  tags: string[]
  discovered: string
  /** `superseded_by`: the name of the entry that replaces this one ('' when not given). */
  supersededBy: string
  /** `resource`: the URI of the one outside thing the entry is about, as written ('' when not given). */
  resource: string
  /** `check`: the name of the CHECKS.md entry that re-checks this one ('' when not given). */
  check: string
  /** `retire_when`: when the entry can be marked superseded ('' when not given). */
  retireWhen: string
  /** `generated`: who wrote the current text and when it last really changed (`at` may be ''); null when absent or without `by`. */
  generated: TrapEvent | null
  /** `verified`: the re-checks that carry both `by` and `at`, in file order. */
  verified: TrapEvent[]
  /** `stale_after` as written ('' when absent). */
  staleAfter: string
  /** `sources`: the entries that carry a `resource`, with every key they hold. */
  sources: Array<{ resource: string; [key: string]: FieldValue }>
  /** `usage_window` beside `sources`, when it is a mapping. */
  usageWindow: { [key: string]: FieldValue } | null
  /** What was written but could not be used: 'generated', 'verified[1]', 'sources[0]'. */
  ignored: string[]
  paths: string[]
  commands: string[]
  /** The body's bold-labelled lines in order (template: symptom, root cause, fix/workaround, evidence). */
  labelled: string[]
  body: string
  /** The frontmatter block as written, for callers that read fields this core does not model. */
  frontmatter: string
  /** Content version of the whole entry (frontmatter + body): dedup key part, so an edited entry can hint again. */
  version: string
}

export declare function parseFlatYaml(block: string): Record<string, string>
export declare function parseInlineList(v: string | undefined): string[]
export declare function stripComment(v: string | undefined): string
export declare function parseFlow(text: string | undefined): FieldValue
export declare function readField(block: string, key: string): FieldValue | undefined
export declare function contentHash(text: string): string
export declare function parseTraps(text: string): TrapEntry[]
export declare const isActive: (e: TrapEntry) => boolean
export declare const hasMatchers: (e: TrapEntry) => boolean

export declare function parseOkfTime(v: string | undefined): number | null
export declare function currentVerified(e: TrapEntry): TrapEvent[]
export declare function trustTier(e: TrapEntry): TrustTier
export declare function isStale(e: TrapEntry, now: number): boolean

export declare const normGlob: (g: string) => string
export declare function globRegExp(pattern: string): RegExp
export declare function matchGlob(pattern: string, path: string): boolean
export declare const matchAny: (patterns: readonly string[], path: string) => string | null

export declare function relToRoot(root: string, abs: string): string | null

export type Segment = {
  /** Words of one simple command, quotes removed; leading `VAR=value` assignments moved to `env`. */
  tokens: string[]
  env: string[]
  /** The operator that ended this segment: '&&', '||', ';', '|', '&', '\n', or '' for the last one. */
  op: string
  /** A subshell boundary marker (`(` / `)`), carrying no words. */
  group?: 'open' | 'close'
}

export type ParsedCommand = {
  segments: Segment[]
  /** Command substitution, backticks, subshell parens, heredocs or an unterminated quote — not plainly readable. */
  isComplex: boolean
}

/** What one segment's words write, without the directory it runs in. */
export type SegmentWrite = {
  path: string
  via: '>' | '>>' | 'cp' | 'mv' | 'rm' | 'tee' | 'sed -i'
  /** remove = rm targets and mv sources (gone afterwards); write = everything else. */
  effect: 'write' | 'remove'
}

export declare function parseCommand(command: string): ParsedCommand
export declare function startsWithTokens(tokens: readonly string[], prefix: string): boolean
export declare const isPathWord: (w: string | undefined) => w is string
export declare function segmentWrites(t: readonly string[]): SegmentWrite[]

export declare function patchPaths(patch: string): string[]

/** `via`: the repo-relative path or the command prefix that matched. */
export type Hit = { entry: TrapEntry; via: string }

export declare function matchFile(entries: readonly TrapEntry[], root: string, filePath: string): Hit[]
export declare function matchFiles(entries: readonly TrapEntry[], root: string, cwd: string, filePaths: readonly string[]): Hit[]
export declare function matchBash(entries: readonly TrapEntry[], root: string, cwd0: string, command: string): Hit[]

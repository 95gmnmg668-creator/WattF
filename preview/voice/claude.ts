/** What the page may borrow from claude.ai: listening, speaking, and choosing a meaning. Everything is optional. */
export interface Dictation { start(): Promise<void>; stop(): Promise<void>; onPartial(f: (e: { text: string }) => void): void; onFinal(f: (e: { text: string }) => void): void; onState(f: (e: { state: string; reason?: string }) => void): void }
export interface Speech { speak(text: string, options?: { language?: string }): Promise<void>; stop(): void }
export interface Sample { json(input: string, options?: { modelTier?: string; signal?: AbortSignal }): Promise<unknown> }
interface Host { use(name: string): Promise<unknown> }

export async function borrow<T>(name: string): Promise<T | null> {
  const host = (window as unknown as { claude?: Host }).claude;
  try { return host ? ((await host.use(name)) as T | null) : null; } catch { return null; }
}

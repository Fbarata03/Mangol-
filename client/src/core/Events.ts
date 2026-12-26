/** Minimal typed-ish event bus so gameplay systems stay decoupled. */
type Handler = (...args: any[]) => void;

export class Events {
  private map = new Map<string, Set<Handler>>();
  on(name: string, h: Handler) {
    let s = this.map.get(name);
    if (!s) this.map.set(name, (s = new Set()));
    s.add(h);
    return () => s!.delete(h);
  }
  emit(name: string, ...args: unknown[]) {
    this.map.get(name)?.forEach(h => h(...args));
  }
}

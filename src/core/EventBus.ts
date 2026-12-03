type Handler<T> = (payload: T) => void;

/** Emissor de eventos tipado. */
export class EventBus<E extends Record<string, unknown>> {
  private handlers: { [K in keyof E]?: Handler<E[K]>[] } = {};

  on<K extends keyof E>(name: K, fn: Handler<E[K]>): () => void {
    (this.handlers[name] ??= []).push(fn);
    return () => {
      this.handlers[name] = this.handlers[name]!.filter((h) => h !== fn);
    };
  }

  emit<K extends keyof E>(name: K, payload: E[K]): void {
    for (const h of this.handlers[name] ?? []) h(payload);
  }
}

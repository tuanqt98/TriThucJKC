import type { User } from "./api";

// In-memory presentation state only. Each page still checks its session and
// every data request remains authorized by the API. Never persist credentials.
let current: User | null = null;
let generation = 0;
const listeners = new Set<() => void>();

export const navigationSession = {
  getSnapshot: () => current,
  getServerSnapshot: (): User | null => null,
  getGeneration: () => generation,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  update(user: User) {
    current = user;
    listeners.forEach((listener) => listener());
  },
  clear() {
    generation += 1;
    current = null;
    listeners.forEach((listener) => listener());
  },
};

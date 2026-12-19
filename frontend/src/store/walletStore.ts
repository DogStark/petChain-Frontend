import { create } from "zustand";

export interface SimulationTimeBounds {
  minTime?: number;
  maxTime?: number;
}

export interface SimulationState {
  xdr: string;
  timeBounds?: SimulationTimeBounds;
  simulatedAt: number;
}

export interface WalletState {
  simulation: SimulationState | null;
  simulationExpired: boolean;
  simulationError: string | null;
  setSimulation: (simulation: SimulationState) => void;
  clearSimulation: () => void;
  checkSimulationExpiry: (now?: number) => boolean;
}

const EXPIRED_MESSAGE = "Transaction expired — please try again";

/**
 * Determines whether a simulated transaction has expired based on its
 * `timeBounds.maxTime` (Stellar time bounds are expressed in Unix seconds).
 */
export function isSimulationExpired(
  simulation: SimulationState | null,
  now: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!simulation) {
    return false;
  }

  const maxTime = simulation.timeBounds?.maxTime;
  if (typeof maxTime !== "number" || maxTime <= 0) {
    return false;
  }

  return now >= maxTime;
}

export const useWalletStore = create<WalletState>((set, get) => ({
  simulation: null,
  simulationExpired: false,
  simulationError: null,

  setSimulation: (simulation) =>
    set({
      simulation,
      simulationExpired: false,
      simulationError: null,
    }),

  clearSimulation: () =>
    set({
      simulation: null,
      simulationExpired: false,
      simulationError: null,
    }),

  checkSimulationExpiry: (now = Math.floor(Date.now() / 1000)) => {
    const { simulation } = get();

    if (!simulation) {
      return false;
    }

    if (isSimulationExpired(simulation, now)) {
      console.warn(
        "[walletStore] Simulated transaction expired; clearing stale simulation state.",
        { maxTime: simulation.timeBounds?.maxTime, now },
      );

      set({
        simulation: null,
        simulationExpired: true,
        simulationError: EXPIRED_MESSAGE,
      });

      return true;
    }

    return false;
  },
}));

import { useEffect } from "react";

import type { RoomParticipant } from "~/lib/game-engine";

type ParticipantControls = {
  upsertParticipant: (participant: Pick<RoomParticipant, "id" | "name">) => void;
  removeParticipant: (participantId: string) => void;
};

type PlayerSession = {
  id: string;
  name: string;
};

export function usePlayerPresence(
  playerSession: PlayerSession | null,
  controls: ParticipantControls,
  heartbeatMs = 5_000,
) {
  const playerId = playerSession?.id ?? null;
  const playerName = playerSession?.name ?? null;

  useEffect(() => {
    if (!playerId || !playerName) {
      return;
    }

    const heartbeat = () => {
      controls.upsertParticipant({
        id: playerId,
        name: playerName,
      });
    };

    heartbeat();

    const interval = window.setInterval(heartbeat, heartbeatMs);
    const onBeforeUnload = () => {
      controls.removeParticipant(playerId);
    };

    // Timers stand still while the phone is in another app, so check in right away on return.
    const onReturn = () => {
      if (document.visibilityState === "visible") {
        heartbeat();
      }
    };

    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("online", onReturn);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("online", onReturn);
      window.clearInterval(interval);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [controls, heartbeatMs, playerId, playerName]);
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Route } from "./+types/host-lobby";
import { Link, useFetcher, useNavigate, useSearchParams } from "react-router";
import { Check, Copy, Home, Loader2, Play, Plus, Share2, Trash2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

import { Avatar, CatMascot, Equalizer, GameCard, GameLayout } from "~/components/game/game-layout";
import { useHostAudio } from "~/components/host/host-audio";
import { SoundPanel } from "~/components/host/sound-panel";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  generateUserPlaylistPackFromPlaylist,
  loadHostPlaylistCatalog,
  removeUserPlaylistBySelectionId,
} from "~/lib/admin-battery.server";
import {
  clampGameSongCount,
  defaultGameSongCount,
  gameSongCountPresets,
  parseGameSongCount,
} from "~/lib/game-settings";
import { phaseDurations, useRoomState } from "~/lib/game-engine";
import {
  clearStoredSpotifyToken,
  getStoredSpotifyTokenStatus,
  storeSpotifyToken,
} from "~/lib/spotify-token";
import { buildUserPlaylistSelectionId } from "~/lib/playlist-selection";
import { cn } from "~/lib/utils";

export function meta({}: Route.MetaArgs) {
  return [{ title: "ChronoJam | Host Lobby" }];
}

type PlaylistCatalogEntry = {
  id: string;
  playlistId: string;
  name: string;
  version: number;
  roundCount: number;
  scope: "base" | "user";
  removable: boolean;
};

type HostLobbyActionResult =
  | {
      ok: true;
      mode: "load-catalog";
      message: string;
      hostSpotifyUserId: string | null;
      playlistCatalog: PlaylistCatalogEntry[];
    }
  | {
      ok: true;
      mode: "add-user-playlist";
      message: string;
      playlistSelectionId: string;
    }
  | {
      ok: true;
      mode: "remove-user-playlist";
      message: string;
      playlistSelectionId: string;
    }
  | {
      ok: false;
      message: string;
    };

function jsonResponse(payload: HostLobbyActionResult, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

function serializeCatalogEntries(
  entries: Awaited<ReturnType<typeof loadHostPlaylistCatalog>>["playlists"],
): PlaylistCatalogEntry[] {
  return entries.map((entry) => ({
    id: entry.selectionId,
    playlistId: entry.playlistId,
    name: entry.name,
    version: entry.version,
    roundCount: entry.roundCount,
    scope: entry.scope,
    removable: entry.removable,
  }));
}

export async function loader({ request }: Route.LoaderArgs) {
  const catalog = await loadHostPlaylistCatalog(request);

  return {
    hostSpotifyUserId: catalog.hostSpotifyUserId,
    playlistCatalog: serializeCatalogEntries(catalog.playlists),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "").trim();
  const browserSpotifyToken = String(formData.get("spotifyAccessToken") ?? "").trim();

  if (intent === "load_catalog") {
    if (!browserSpotifyToken) {
      return jsonResponse(
        {
          ok: false,
          message: "Spotify access token is required.",
        },
        400,
      );
    }

    try {
      const catalog = await loadHostPlaylistCatalog(request, browserSpotifyToken, {
        requireProfile: true,
      });
      return jsonResponse({
        ok: true,
        mode: "load-catalog",
        message: "Catalog loaded.",
        hostSpotifyUserId: catalog.hostSpotifyUserId,
        playlistCatalog: serializeCatalogEntries(catalog.playlists),
      });
    } catch (error) {
      return jsonResponse(
        {
          ok: false,
          message: error instanceof Error ? error.message : "Catalog load failed.",
        },
        400,
      );
    }
  }

  if (intent === "add_user_playlist") {
    const playlistPackId = String(formData.get("playlistPackId") ?? "").trim();
    const playlist = String(formData.get("playlist") ?? "").trim();

    if (!playlistPackId) {
      return jsonResponse(
        {
          ok: false,
          message: "Pack ID is required.",
        },
        400,
      );
    }
    if (!playlist) {
      return jsonResponse(
        {
          ok: false,
          message: "Spotify playlist URL or ID is required.",
        },
        400,
      );
    }

    try {
      const generated = await generateUserPlaylistPackFromPlaylist(
        playlistPackId,
        playlist,
        request,
        browserSpotifyToken || undefined,
      );
      return jsonResponse({
        ok: true,
        mode: "add-user-playlist",
        message: `Imported "${generated.playlistName}" as ${generated.playlistId} (v${generated.version}).`,
        playlistSelectionId: buildUserPlaylistSelectionId(
          generated.hostSpotifyUserId,
          generated.playlistId,
          generated.version,
        ),
      });
    } catch (error) {
      return jsonResponse(
        {
          ok: false,
          message: error instanceof Error ? error.message : "Playlist import failed.",
        },
        400,
      );
    }
  }

  if (intent === "remove_user_playlist") {
    const playlistSelectionId = String(formData.get("playlistSelectionId") ?? "").trim();
    if (!playlistSelectionId) {
      return jsonResponse(
        {
          ok: false,
          message: "Playlist selection ID is required.",
        },
        400,
      );
    }

    try {
      const removed = await removeUserPlaylistBySelectionId(
        playlistSelectionId,
        request,
        browserSpotifyToken || undefined,
      );
      return jsonResponse({
        ok: true,
        mode: "remove-user-playlist",
        message: `Removed "${removed.playlistId}" (${removed.removedFiles} file${removed.removedFiles === 1 ? "" : "s"}).`,
        playlistSelectionId,
      });
    } catch (error) {
      return jsonResponse(
        {
          ok: false,
          message: error instanceof Error ? error.message : "Playlist removal failed.",
        },
        400,
      );
    }
  }

  return jsonResponse(
    {
      ok: false,
      message: "Unknown action.",
    },
    400,
  );
}

export default function HostLobby({ params, loaderData }: Route.ComponentProps) {
  const roomId = params.roomId;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const playlistMutation = useFetcher<HostLobbyActionResult>();
  const catalogMutation = useFetcher<HostLobbyActionResult>();
  const room = useRoomState(roomId, "host");
  const { stopGameMusic } = useHostAudio();
  const finishedResetAppliedRef = useRef(false);
  const handledRemovalRef = useRef("");
  const lastCatalogTokenRef = useRef("");

  const [spotifyTokenPresent, setSpotifyTokenPresent] = useState(false);
  const [spotifyTokenStatus, setSpotifyTokenStatus] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [browserSpotifyToken, setBrowserSpotifyToken] = useState("");
  const [tokenExpiresAt, setTokenExpiresAt] = useState(0);
  const [tokenCheckedAt, setTokenCheckedAt] = useState(Date.now());
  const [copied, setCopied] = useState(false);
  const { applyLobbySetup } = room.controls;

  /** Draws a new set of songs on the server. Starting is blocked until those songs have arrived. */
  const syncSetup = useCallback(
    async (playlistIds: string[], songCount: number) => {
      const setupKey = `${playlistIds.join(",")}|${songCount}`;
      latestSetupKeyRef.current = setupKey;
      setSyncing(true);
      await applyLobbySetup({ playlistIds, songCount });
      if (latestSetupKeyRef.current === setupKey) {
        setSyncing(false);
        setSettingsDirty(false);
      }
    },
    [applyLobbySetup],
  );

  useEffect(() => {
    setJoinUrl(`${window.location.origin}/play/join?room=${encodeURIComponent(roomId)}`);
    setCanShare(typeof navigator.share === "function");
  }, [roomId]);

  const [hostSpotifyUserId, setHostSpotifyUserId] = useState<string | null>(loaderData.hostSpotifyUserId);
  const [playlistCatalog, setPlaylistCatalog] = useState<PlaylistCatalogEntry[]>(loaderData.playlistCatalog);
  const [selectedPlaylistIds, setSelectedPlaylistIds] = useState<string[]>([]);
  const [requestedSongCount, setRequestedSongCount] = useState(defaultGameSongCount);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const latestSetupKeyRef = useRef("");
  const [joinUrl, setJoinUrl] = useState("");
  const [canShare, setCanShare] = useState(false);
  const mutationPending = playlistMutation.state !== "idle";
  const mutationResult = playlistMutation.data ?? null;
  const tokenMissing = !browserSpotifyToken;
  const tokenExpired = !tokenMissing && tokenExpiresAt > 0 && tokenExpiresAt <= tokenCheckedAt;
  const tokenValid = spotifyTokenPresent && !tokenMissing && !tokenExpired;
  const tokenRemainingMinutes = tokenValid ? Math.max(1, Math.ceil((tokenExpiresAt - tokenCheckedAt) / 60_000)) : 0;

  const readinessRows = useMemo(
    () =>
      room.state.participants.map((player) => {
        const readiness = room.state.preloadReadiness[player.id];
        const ready = Boolean(readiness?.gamePackLoaded) && Boolean(readiness?.autocompleteLoaded);

        return {
          player,
          ready,
        };
      }),
    [room.state.participants, room.state.preloadReadiness],
  );
  const readyCount = readinessRows.filter((entry) => entry.ready).length;
  const allReady = readinessRows.length > 0 && readyCount === readinessRows.length;

  const syncTokenState = (preserveStatus = true) => {
    const status = getStoredSpotifyTokenStatus(0);
    const now = Date.now();
    setTokenCheckedAt(now);

    if (status.expired && status.accessToken) {
      clearStoredSpotifyToken();
      setSpotifyTokenPresent(false);
      setBrowserSpotifyToken("");
      setTokenExpiresAt(0);
      setCatalogError("");
      setSpotifyTokenStatus("Spotify token expired. Reconnect Spotify.");
      return;
    }

    setSpotifyTokenPresent(!status.missing && !status.expired);
    setBrowserSpotifyToken(status.missing ? "" : status.accessToken);
    setTokenExpiresAt(status.missing ? 0 : status.expiresAt);

    if (!preserveStatus) {
      if (status.missing) {
        setCatalogError("");
        setSpotifyTokenStatus("Spotify token missing. Connect Spotify.");
      } else {
        setSpotifyTokenStatus("Spotify token ready.");
      }
      return;
    }

    if (status.missing) {
      setSpotifyTokenStatus((current) => current || "Spotify token missing. Connect Spotify.");
    }
  };

  useEffect(() => {
    if (room.state.lifecycle !== "running") {
      return;
    }

    navigate(`/host/game/${roomId}`, { replace: true, viewTransition: true });
  }, [navigate, room.state.lifecycle, roomId]);

  // Silence music left over from the last game. Delayed because the room briefly looks like a lobby
  // while its real state loads, and a running game redirects straight back to the game screen.
  useEffect(() => {
    if (room.state.lifecycle === "running") {
      return;
    }

    const timer = window.setTimeout(stopGameMusic, 800);
    return () => window.clearTimeout(timer);
  }, [room.state.lifecycle, stopGameMusic]);

  useEffect(() => {
    if (room.state.lifecycle === "finished") {
      if (finishedResetAppliedRef.current) {
        return;
      }

      finishedResetAppliedRef.current = true;
      void syncSetup(room.state.playlistIds, room.state.gameSongCount);
      return;
    }

    finishedResetAppliedRef.current = false;
  }, [room.state.gameSongCount, room.state.lifecycle, room.state.playlistIds, syncSetup]);

  useEffect(() => {
    syncTokenState();
    const timer = window.setInterval(() => {
      syncTokenState();
    }, 15_000);

    const onStorage = (event: StorageEvent) => {
      if (
        event.key !== "chronojam:spotify-access-token" &&
        event.key !== "chronojam:spotify-access-token-expiry"
      ) {
        return;
      }
      syncTokenState();
    };

    window.addEventListener("storage", onStorage);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    const oauthToken = searchParams.get("spotify_access_token");
    const oauthExpiry = searchParams.get("spotify_expires_in");
    const oauthError = searchParams.get("spotify_error");

    if (oauthError) {
      setCatalogError("");
      setSpotifyTokenStatus(`Spotify auth error: ${oauthError}`);
    }

    if (oauthToken) {
      const parsedExpiry = Number(oauthExpiry);
      storeSpotifyToken(oauthToken, Number.isFinite(parsedExpiry) && parsedExpiry > 0 ? parsedExpiry : 60 * 60);
      setCatalogError("");
      setSpotifyTokenStatus("Spotify connected. Access token saved.");
      lastCatalogTokenRef.current = "";
      syncTokenState(false);
    }

    const nextParams = new URLSearchParams(searchParams);
    let changed = false;
    for (const key of ["spotify_access_token", "spotify_expires_in", "spotify_scope", "spotify_error"]) {
      if (nextParams.has(key)) {
        nextParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!tokenValid || !browserSpotifyToken) {
      lastCatalogTokenRef.current = "";
      setCatalogError("");
      return;
    }

    if (lastCatalogTokenRef.current === browserSpotifyToken || catalogMutation.state !== "idle") {
      return;
    }

    lastCatalogTokenRef.current = browserSpotifyToken;
    catalogMutation.submit(
      {
        intent: "load_catalog",
        spotifyAccessToken: browserSpotifyToken,
      },
      { method: "post" },
    );
  }, [browserSpotifyToken, catalogMutation, tokenValid]);

  useEffect(() => {
    const catalogResult = catalogMutation.data;
    if (!catalogResult) {
      return;
    }

    if (!catalogResult.ok) {
      setCatalogError(catalogResult.message);
      setSpotifyTokenStatus(catalogResult.message);
      return;
    }

    if (catalogResult.mode !== "load-catalog") {
      return;
    }

    setCatalogError("");
    setHostSpotifyUserId(catalogResult.hostSpotifyUserId);
    setPlaylistCatalog(catalogResult.playlistCatalog);
  }, [catalogMutation.data]);

  useEffect(() => {
    if (settingsDirty) {
      return;
    }

    setSelectedPlaylistIds((current) => {
      const next =
        room.state.playlistIds.length > 0
          ? room.state.playlistIds
          : playlistCatalog.length > 0
            ? [playlistCatalog[0]!.id]
            : [];
      return current.join(",") === next.join(",") ? current : next;
    });
    setRequestedSongCount((current) => (current === room.state.gameSongCount ? current : room.state.gameSongCount));
  }, [playlistCatalog, room.state.gameSongCount, room.state.playlistIds, settingsDirty]);

  const playlistEntries = useMemo<PlaylistCatalogEntry[]>(() => {
    const baseEntries = playlistCatalog;
    const knownIds = new Set(baseEntries.map((entry) => entry.id));
    const missingSelected = selectedPlaylistIds
      .filter((playlistId) => !knownIds.has(playlistId))
      .map((playlistId) => ({
        id: playlistId,
        playlistId,
        name: playlistId,
        version: 1,
        roundCount: defaultGameSongCount,
        scope: "base" as const,
        removable: false,
      }));

    return [...baseEntries, ...missingSelected];
  }, [playlistCatalog, selectedPlaylistIds]);

  const userPlaylistEntries = useMemo(
    () => playlistEntries.filter((entry) => entry.scope === "user" && entry.removable),
    [playlistEntries],
  );

  const normalizedSelectedPlaylistIds = useMemo(() => {
    const sanitized = [...new Set(selectedPlaylistIds.map((id) => id.trim()).filter((id) => id.length > 0))];
    if (sanitized.length > 0) {
      return sanitized;
    }

    if (playlistEntries.length > 0) {
      return [playlistEntries[0]!.id];
    }

    return [];
  }, [playlistEntries, selectedPlaylistIds]);

  const selectedRoundCapacity = useMemo(() => {
    const roundCountByPlaylistId = new Map(playlistEntries.map((entry) => [entry.id, entry.roundCount] as const));
    const selectedTotal = normalizedSelectedPlaylistIds.reduce(
      (total, playlistId) => total + (roundCountByPlaylistId.get(playlistId) ?? 0),
      0,
    );

    return selectedTotal > 0 ? selectedTotal : defaultGameSongCount;
  }, [normalizedSelectedPlaylistIds, playlistEntries]);

  useEffect(() => {
    setRequestedSongCount((current) => clampGameSongCount(current, selectedRoundCapacity, defaultGameSongCount));
  }, [selectedRoundCapacity]);

  const selectedGameSongCount = useMemo(
    () => clampGameSongCount(requestedSongCount, selectedRoundCapacity, defaultGameSongCount),
    [requestedSongCount, selectedRoundCapacity],
  );

  const setupChanged =
    normalizedSelectedPlaylistIds.join(",") !== room.state.playlistIds.join(",") ||
    selectedGameSongCount !== room.state.gameSongCount;
  const canStart = tokenValid && room.state.lifecycle === "lobby" && !setupChanged && !syncing;

  // Settings save themselves shortly after the last change.
  useEffect(() => {
    if (!tokenValid || !settingsDirty || room.state.lifecycle === "running") {
      return;
    }

    if (!setupChanged) {
      if (!syncing) {
        setSettingsDirty(false);
      }
      return;
    }

    const timer = window.setTimeout(() => {
      void syncSetup(normalizedSelectedPlaylistIds, selectedGameSongCount);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [
    normalizedSelectedPlaylistIds,
    room.state.lifecycle,
    selectedGameSongCount,
    settingsDirty,
    setupChanged,
    syncSetup,
    syncing,
    tokenValid,
  ]);

  useEffect(() => {
    if (!mutationResult || !mutationResult.ok) {
      return;
    }

    if (mutationResult.mode !== "add-user-playlist" && mutationResult.mode !== "remove-user-playlist") {
      return;
    }

    if (!browserSpotifyToken || catalogMutation.state !== "idle") {
      return;
    }

    catalogMutation.submit(
      {
        intent: "load_catalog",
        spotifyAccessToken: browserSpotifyToken,
      },
      { method: "post" },
    );
  }, [browserSpotifyToken, catalogMutation, mutationResult]);

  useEffect(() => {
    if (!mutationResult || !mutationResult.ok || mutationResult.mode !== "remove-user-playlist") {
      return;
    }

    const removedSelectionId = mutationResult.playlistSelectionId;
    if (handledRemovalRef.current === removedSelectionId) {
      return;
    }
    handledRemovalRef.current = removedSelectionId;

    setSelectedPlaylistIds((current) => {
      if (!current.includes(removedSelectionId)) {
        return current;
      }
      const next = current.filter((playlistId) => playlistId !== removedSelectionId);
      if (next.length > 0) {
        return next;
      }
      return playlistCatalog.length > 0 ? [playlistCatalog[0]!.id] : [];
    });
    setSettingsDirty(true);
  }, [mutationResult, playlistCatalog]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const shareLink = async () => {
    try {
      await navigator.share({ title: "ChronoJam", text: `Join my music quiz, room ${roomId}`, url: joinUrl });
    } catch {
      // The host closed the share sheet.
    }
  };

  const togglePack = (packId: string) => {
    if (normalizedSelectedPlaylistIds.includes(packId)) {
      if (normalizedSelectedPlaylistIds.length > 1) {
        setSettingsDirty(true);
        setSelectedPlaylistIds(normalizedSelectedPlaylistIds.filter((id) => id !== packId));
      }
      return;
    }

    setSettingsDirty(true);
    setSelectedPlaylistIds([...normalizedSelectedPlaylistIds, packId]);
  };

  const connectHref = `/auth/spotify/start?${new URLSearchParams({ room: roomId }).toString()}`;
  const playerCount = readinessRows.length;
  const roundMs = phaseDurations.LISTEN + phaseDurations.REVEAL + phaseDurations.INTERMISSION;
  const gameMinutes = Math.max(1, Math.round((selectedGameSongCount * roundMs) / 60_000));
  const startHint = !tokenValid
    ? "Connect Spotify to start."
    : setupChanged || syncing
      ? "Picking the songs…"
      : playerCount === 0
        ? "Nobody has joined yet."
        : allReady
          ? "Everyone is ready!"
          : `${readyCount} of ${playerCount} ready. Late phones will catch up.`;

  return (
    <GameLayout className="max-w-5xl">
      <div className="grid gap-5 pb-32 lg:grid-cols-[1fr_1.35fr] lg:items-start">
        <div className="flex flex-col gap-5">
          <GameCard className="animate-slide-up overflow-hidden text-center">
            <div className="bg-butter px-5 pb-4 pt-5">
              <h1 className="text-lg font-bold">Join with this code</h1>
              <p className="font-display text-[clamp(4rem,20vw,6rem)] leading-none tracking-wide">{roomId}</p>
            </div>
            <div className="flex items-center justify-center gap-5 border-t-[3px] border-ink p-5">
              <div className="grid h-32 w-32 shrink-0 place-items-center">
                {joinUrl ? (
                  <QRCodeSVG value={joinUrl} size={128} fgColor="#2a1330" bgColor="#ffffff" title="Scan to join the room" />
                ) : null}
              </div>
              <div className="flex flex-col items-start gap-2">
                <p className="text-left font-semibold leading-snug">Scan it, or send the link.</p>
                {canShare ? (
                  <Button size="sm" variant="secondary" onClick={() => void shareLink()}>
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    Share
                  </Button>
                ) : null}
                <Button size="sm" variant={copied ? "success" : "outline"} onClick={() => void copyLink()}>
                  {copied ? (
                    <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  {copied ? "Copied" : "Copy link"}
                </Button>
              </div>
            </div>
          </GameCard>

          <GameCard className="animate-slide-up p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-2xl leading-none">Players</h2>
              {playerCount > 0 ? (
                <Badge variant={allReady ? "success" : "default"}>
                  {readyCount}/{playerCount} ready
                </Badge>
              ) : null}
            </div>
            {playerCount === 0 ? (
              <div className="flex items-center gap-4">
                <CatMascot variant="thinking" size="md" className="animate-bob" />
                <p className="text-lg font-semibold leading-snug">Quiet in here. Players pop up as they join.</p>
              </div>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {readinessRows.map(({ player, ready }) => (
                  <li
                    key={player.id}
                    className={cn(
                      "animate-pop flex max-w-full items-center gap-2 rounded-full border-[3px] border-ink py-1 pl-1 pr-3 transition-colors",
                      ready ? "bg-mint" : "bg-white",
                    )}
                  >
                    <Avatar name={player.name} color={player.color} className="h-8 w-8 text-sm" />
                    <span className="truncate text-lg font-bold">{player.name}</span>
                    {ready ? (
                      <Check className="h-4 w-4 shrink-0" strokeWidth={3.5} aria-label="Ready" />
                    ) : (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-label="Loading" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </GameCard>
        </div>

        <div className={cn("flex flex-col gap-5", !tokenValid && "order-first lg:order-none")}>
          {!tokenValid ? (
            <GameCard className="animate-slide-up flex flex-col items-center gap-4 p-6 text-center">
              <CatMascot variant="chill" size="lg" />
              <h2 className="text-balance font-display text-3xl leading-none">Plug in your Spotify</h2>
              <p className="max-w-sm text-lg font-medium">
                {tokenExpired ? "Your Spotify session ran out." : "The music plays from your Premium account."} Connect to
                pick songs and start.
              </p>
              <Button asChild variant="success" size="lg">
                <a href={connectHref}>Connect Spotify</a>
              </Button>
              {spotifyTokenStatus.includes("error") ? (
                <p role="alert" className="font-semibold text-destructive">
                  {spotifyTokenStatus}
                </p>
              ) : null}
            </GameCard>
          ) : (
            <>
              <GameCard className="animate-slide-up p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="font-display text-2xl leading-none">Pick your records</h2>
                  {setupChanged || syncing ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Saving" /> : null}
                </div>
                <div className="grid grid-cols-2 gap-x-9 gap-y-5 pr-6 sm:grid-cols-3">
                  {playlistEntries.map((entry, index) => (
                    <PackSleeve
                      key={entry.id}
                      name={entry.name}
                      songCount={entry.roundCount}
                      color={sleeveColors[index % sleeveColors.length]!}
                      selected={normalizedSelectedPlaylistIds.includes(entry.id)}
                      onToggle={() => togglePack(entry.id)}
                    />
                  ))}
                </div>

                <div className="mt-6">
                  <div className="mb-2 flex items-baseline justify-between gap-3">
                    <h3 className="text-lg font-bold">How many songs?</h3>
                    <p className="font-medium text-ink-soft">About {gameMinutes} min</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {gameSongCountPresets.map((preset) => (
                      <Button
                        key={preset}
                        type="button"
                        variant={selectedGameSongCount === preset ? "accent" : "outline"}
                        aria-pressed={selectedGameSongCount === preset}
                        className="min-w-14 font-display text-lg font-normal"
                        onClick={() => {
                          setSettingsDirty(true);
                          setRequestedSongCount(preset);
                        }}
                        disabled={preset > selectedRoundCapacity}
                      >
                        {preset}
                      </Button>
                    ))}
                    <label className="flex items-center gap-2 font-semibold">
                      <span className="sr-only">Custom number of songs, up to {selectedRoundCapacity}</span>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={selectedRoundCapacity}
                        value={requestedSongCount}
                        onChange={(event) => {
                          const parsed = parseGameSongCount(event.target.value);
                          if (parsed === null) {
                            return;
                          }
                          setSettingsDirty(true);
                          setRequestedSongCount(clampGameSongCount(parsed, selectedRoundCapacity, defaultGameSongCount));
                        }}
                        className="h-11 w-20 px-2 text-center"
                      />
                    </label>
                  </div>
                </div>

                <details className="mt-5 border-t-2 border-ink/10 pt-4">
                  <summary className="flex w-fit cursor-pointer list-none items-center gap-2 font-bold [&::-webkit-details-marker]:hidden">
                    <Plus className="h-5 w-5" strokeWidth={3} aria-hidden="true" />
                    Add your own Spotify playlist
                  </summary>
                  <playlistMutation.Form method="post" className="mt-3 grid gap-3">
                    <input type="hidden" name="intent" value="add_user_playlist" />
                    <input type="hidden" name="spotifyAccessToken" value={browserSpotifyToken} />
                    <label className="grid gap-1 font-semibold">
                      Playlist link
                      <Input
                        name="playlist"
                        placeholder="https://open.spotify.com/playlist/..."
                        required
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        disabled={mutationPending}
                      />
                    </label>
                    <label className="grid gap-1 font-semibold">
                      Short name
                      <Input
                        name="playlistPackId"
                        placeholder="my-party-mix"
                        required
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        disabled={mutationPending}
                      />
                    </label>
                    <Button type="submit" variant="secondary" className="w-fit" disabled={mutationPending}>
                      {mutationPending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : null}
                      Add playlist
                    </Button>
                  </playlistMutation.Form>

                  {mutationResult ? (
                    <p
                      role="status"
                      className={cn("mt-3 font-semibold", mutationResult.ok ? "text-ink" : "text-destructive")}
                    >
                      {mutationResult.message}
                    </p>
                  ) : null}

                  {!hostSpotifyUserId && catalogMutation.state === "idle" ? (
                    <catalogMutation.Form method="post" className="mt-3 flex flex-wrap items-center gap-3">
                      <input type="hidden" name="intent" value="load_catalog" />
                      <input type="hidden" name="spotifyAccessToken" value={browserSpotifyToken} />
                      <p className="font-medium text-ink-soft">
                        {catalogError || "Your own playlists haven't loaded."}
                      </p>
                      <Button type="submit" variant="outline" size="sm">
                        Try again
                      </Button>
                    </catalogMutation.Form>
                  ) : null}

                  {userPlaylistEntries.length > 0 ? (
                    <ul className="mt-4 flex flex-col gap-2">
                      {userPlaylistEntries.map((entry) => (
                        <li key={entry.id} className="flex items-center justify-between gap-2 rounded-2xl bg-muted py-2 pl-4 pr-2">
                          <span className="min-w-0 truncate font-semibold">{entry.name}</span>
                          <playlistMutation.Form method="post">
                            <input type="hidden" name="intent" value="remove_user_playlist" />
                            <input type="hidden" name="playlistSelectionId" value={entry.id} />
                            <input type="hidden" name="spotifyAccessToken" value={browserSpotifyToken} />
                            <Button type="submit" variant="outline" size="sm" disabled={mutationPending}>
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                              Remove
                            </Button>
                          </playlistMutation.Form>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </details>
              </GameCard>

              <GameCard className="animate-slide-up p-5">
                <h2 className="mb-4 font-display text-2xl leading-none">Sound check</h2>
                <SoundPanel />
              </GameCard>

              <p className="px-2 font-medium">
                Spotify stays connected for {tokenRemainingMinutes} more min.{" "}
                <a href={connectHref} className="font-bold underline">
                  Reconnect
                </a>
                {tokenRemainingMinutes < gameMinutes ? " first, or it will run out mid-game." : null}
              </p>
            </>
          )}

          <div className="flex flex-wrap justify-center gap-2 lg:justify-start">
            <Button asChild variant="ghost">
              <Link to="/" viewTransition>
                <Home className="h-5 w-5" aria-hidden="true" />
                Home
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link to="/host/lobby" viewTransition>
                New room
              </Link>
            </Button>
          </div>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t-[3px] border-ink bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Equalizer className={cn("hidden h-9 w-12 sm:flex", !canStart && "opacity-30")} />
            <p className="text-balance font-bold leading-tight" role="status">
              {startHint}
            </p>
          </div>
          <Button size="xl" className="h-16 shrink-0 px-6 sm:px-10" onClick={room.controls.startGame} disabled={!canStart}>
            <Play className="h-6 w-6 fill-current" aria-hidden="true" />
            Start
          </Button>
        </div>
      </div>
    </GameLayout>
  );
}

const sleeveColors = ["var(--coral)", "var(--sky)", "var(--butter)", "var(--lilac)", "var(--mint)"];

/** A playlist as a record sleeve. Picking it slides the record out. */
function PackSleeve({
  name,
  songCount,
  color,
  selected,
  onToggle,
}: {
  name: string;
  songCount: number;
  color: string;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button type="button" aria-pressed={selected} onClick={onToggle} className="group relative aspect-square text-left">
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-[5%] rounded-full border-[3px] border-ink bg-[#170a1b] transition-transform duration-500 ease-[var(--spring)]",
          selected ? "translate-x-[27%] rotate-180" : "translate-x-0",
        )}
      >
        <span className="absolute inset-[14%] rounded-full border border-white/20" />
        <span className="absolute inset-[24%] rounded-full border border-white/20" />
        <span className="absolute inset-[35%] rounded-full border-2 border-ink" style={{ backgroundColor: color }} />
      </span>
      <span
        className={cn(
          "absolute inset-0 flex flex-col justify-between overflow-hidden rounded-xl border-[3px] border-ink p-3 transition-transform duration-300 ease-[var(--spring)] group-active:scale-95",
          selected ? "-rotate-2" : "group-hover:-translate-y-1",
        )}
        style={{ backgroundColor: color }}
      >
        <span className="line-clamp-3 break-words font-display text-xl leading-none sm:text-2xl">{name}</span>
        <span className="flex items-end justify-between gap-1">
          <span className="text-sm font-semibold leading-tight">{songCount} songs</span>
          <span
            className={cn(
              "grid h-7 w-7 shrink-0 place-items-center rounded-full border-[3px] border-ink transition-colors",
              selected ? "bg-ink text-white" : "bg-white/70",
            )}
          >
            {selected ? <Check className="animate-pop h-4 w-4" strokeWidth={4} aria-hidden="true" /> : null}
          </span>
        </span>
      </span>
    </button>
  );
}

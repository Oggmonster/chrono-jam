import { Outlet } from "react-router";

import { HostAudioProvider } from "~/components/host/host-audio";

/** Shared by the lobby and the game so the Spotify player survives the jump between them. */
export default function HostLayout() {
  return (
    <HostAudioProvider>
      <Outlet />
    </HostAudioProvider>
  );
}

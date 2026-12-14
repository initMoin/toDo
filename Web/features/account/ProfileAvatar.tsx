"use client";

import { useEffect, useSyncExternalStore, type CSSProperties } from "react";
import Image from "next/image";
import { useAuth } from "@/features/auth/AuthProvider";

export function ProfileAvatar({
  username,
  ownerID,
  avatarPath,
  size = 44,
  className = "",
}: {
  username: string;
  ownerID: string;
  avatarPath: string | null;
  size?: number;
  className?: string;
}) {
  const { user, isResolved, webAccessState, profileImageCache } = useAuth();
  const revision = useSyncExternalStore(profileImageCache.subscribe, profileImageCache.getSnapshot, profileImageCache.getServerSnapshot);
  const viewerID = user?.id ?? "";
  const enabled = isResolved && ["granted", "readOnly"].includes(webAccessState);
  const image = enabled ? profileImageCache.read(viewerID, ownerID, avatarPath) : null;
  const avatarURL = image?.url ?? null;

  useEffect(() => {
    if (!enabled || !viewerID || !avatarPath) return;
    void profileImageCache.load(viewerID, ownerID, avatarPath);
    const refresh = setInterval(() => void profileImageCache.load(viewerID, ownerID, avatarPath), 60_000);
    return () => clearInterval(refresh);
  }, [avatarPath, enabled, ownerID, profileImageCache, revision, viewerID]);

  return (
    <span
      key={avatarURL ?? "empty-profile-image"}
      className={`profile-avatar ${className}`.trim()}
      style={{ "--profile-avatar-size": `${size}px`, width: `${size}px`, height: `${size}px` } as CSSProperties}
      role="img"
      aria-label={`Profile image for @${username}`}
      title={image?.status === "error" ? "Profile image unavailable" : undefined}
    >
      {avatarURL ? (
        <Image
          src={avatarURL}
          alt=""
          width={size}
          height={size}
          unoptimized
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      ) : null}
    </span>
  );
}

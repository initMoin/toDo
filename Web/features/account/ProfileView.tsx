"use client";

import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { AccountSetupCard } from "@/features/auth/AccountSetupCard";
import { SignInCard } from "@/features/auth/SignInCard";
import { useAuth } from "@/features/auth/AuthProvider";
import { LoadingCard } from "@/components/StateCard";
import { ProfileAvatar } from "./ProfileAvatar";
import { paintProfileCrop, PROFILE_IMAGE_BACKGROUND, profileCropGeometry } from "@/lib/profileCrop";

export function ProfileView() {
  const { user, isLoading, isConfigured, isResolved } = useAuth();
  if (!isConfigured) {
    return <div className="state-layout"><ProfileState title="Connect Supabase to open My Profile"><p>Add the browser-safe Supabase values to <code>Web/.env.local</code> and restart the local server.</p></ProfileState></div>;
  }
  if (isLoading) {
    return <div className="state-layout"><LoadingCard /></div>;
  }
  if (!user) {
    return <div className="auth-layout"><SignInCard /></div>;
  }
  if (!isResolved) {
    return <div className="auth-layout"><AccountSetupCard /></div>;
  }
  return <ResolvedProfileView key={user.id} />;
}

function ResolvedProfileView() {
  const { user, profileUsername, profileAvatarPath, saveProfileImage, webAccessState, error: authError } = useAuth();
  const readOnly = webAccessState !== "granted";
  const [imageSource, setImageSource] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isSavingImage, setIsSavingImage] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  if (!user) return null;

  const username = profileUsername ?? "todo-user";
  const providers = (user.identities ?? []).map((identity) => identity.provider);

  function closeImageEditor() {
    setImageSource(null);
    chooseRef.current?.focus();
  }

  function handleImagePreparationError(message: string) {
    setImageError(message);
    closeImageEditor();
  }

  function handleImageSelection(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    setImageError(null);
    if (readOnly) return;
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setImageError("Choose an image file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setImageError("Choose an image smaller than 5 MB.");
      return;
    }
    setImageSource(URL.createObjectURL(file));
  }

  async function handleImageSave(image: Blob) {
    if (readOnly) return;
    setIsSavingImage(true);
    setImageError(null);
    try {
      const didSave = await saveProfileImage(image);
      if (!didSave) return;
      closeImageEditor();
    } catch (error) {
      setImageError(error instanceof Error ? error.message : "Your profile image could not be saved.");
    } finally {
      setIsSavingImage(false);
    }
  }

  return (
    <section className="profile-shell" aria-labelledby="profile-title">
      <h1 className="sr-only" id="profile-title">my profile</h1>
      <section className="profile-summary" aria-label="Profile summary">
        <div className="profile-avatar-editor-trigger">
          <ProfileAvatar username={username} ownerID={user.id} avatarPath={profileAvatarPath} size={88} />
          <button ref={chooseRef} className="profile-avatar-action" type="button" disabled={readOnly} aria-label={profileAvatarPath ? "Adjust profile image" : "Choose profile image"} onClick={() => inputRef.current?.click()}>
            <Icon name={profileAvatarPath ? "edit" : "plus"} size={16} />
          </button>
          <input ref={inputRef} hidden type="file" accept="image/*" disabled={readOnly} onChange={handleImageSelection} />
        </div>
        <div>
          <p className="eyebrow">toDō account</p>
          <h2>@{username}</h2>
        </div>
      </section>

      {imageSource && !readOnly ? <ProfileImageEditor key={imageSource} source={imageSource} isSaving={isSavingImage} onCancel={closeImageEditor} onError={handleImagePreparationError} onSave={(image) => void handleImageSave(image)} /> : null}
      {imageError || (authError && !authError.includes("VITE_SUPABASE")) ? <p className="profile-inline-error" role="alert">{imageError ?? authError}</p> : null}

      <section className="profile-section" aria-labelledby="profile-details-title">
        <h2 className="profile-section-title" id="profile-details-title">Profile</h2>
        <div className="profile-section-card">
          <ProfileRow label="Username" value={`@${username}`} />
          <ProfileRow label="Profile image" value={profileAvatarPath ? "Set" : "Not set"} />
        </div>
      </section>

      <section className="profile-section" aria-labelledby="profile-sign-in-title">
        <h2 className="profile-section-title" id="profile-sign-in-title">Sign-In Methods</h2>
        <div className="profile-section-card">
          {providers.map((provider) => <ProfileRow key={provider} label={providerLabel(provider)} value="Connected" />)}
        </div>
      </section>

    </section>
  );
}

function ProfileImageEditor({ source, isSaving, onCancel, onSave, onError }: { source: string; isSaving: boolean; onCancel: () => void; onSave: (image: Blob) => void; onError: (message: string) => void }) {
  const imageRef = useRef<HTMLImageElement>(null);
  const zoomRef = useRef<HTMLInputElement>(null);
  const openingFocusRef = useRef<Element | null>(null);
  const activeRef = useRef(true);
  const preparingRef = useRef(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const isBusy = isSaving || isPreparing;
  const [zoomPercent, setZoomPercent] = useState(100);
  const zoom = zoomPercent / 100;
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const geometry = dimensions ? profileCropGeometry(dimensions.width, dimensions.height, zoom, position) : null;
  const canMoveX = Boolean(zoom > 0 && geometry && Math.abs(geometry.display.width - 100) > .000001);
  const canMoveY = Boolean(zoom > 0 && geometry && Math.abs(geometry.display.height - 100) > .000001);
  const dragRef = useRef<{ x: number; y: number; rangeX: number; rangeY: number; position: { x: number; y: number } } | null>(null);
  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; URL.revokeObjectURL(source); };
  }, [source]);
  useEffect(() => { openingFocusRef.current = document.activeElement; }, []);
  useEffect(() => {
    if (!dimensions) return;
    // Focus a real control after the selected image loads, not the empty preview
    // while the native file chooser is still returning. Do not steal moved focus.
    const frame = window.requestAnimationFrame(() => {
      if (document.activeElement === openingFocusRef.current || document.activeElement === document.body) zoomRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [dimensions]);
  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (isBusy || !geometry || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const bounds = event.currentTarget.getBoundingClientRect();
    dragRef.current = { x: event.clientX, y: event.clientY, position,
      rangeX: canMoveX ? bounds.width * Math.abs(geometry.display.width / 100 - 1) : 0,
      rangeY: canMoveY ? bounds.height * Math.abs(geometry.display.height / 100 - 1) : 0 };
  }
  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current; if (isBusy || !drag) return;
    setPosition({ x: drag.rangeX > 0 ? clamp(drag.position.x + 2 * (event.clientX - drag.x) / drag.rangeX, -1, 1) : drag.position.x,
      y: drag.rangeY > 0 ? clamp(drag.position.y + 2 * (event.clientY - drag.y) / drag.rangeY, -1, 1) : drag.position.y });
  }
  function handlePointerUp() { dragRef.current = null; }
  async function finalizeImage() {
    const image = imageRef.current;
    if (isSaving || preparingRef.current || zoomPercent === 0 || !image?.naturalWidth || !image.naturalHeight) return;
    preparingRef.current = true;
    setIsPreparing(true);
    try {
      const crop = profileCropGeometry(image.naturalWidth, image.naturalHeight, zoom, position);
      const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 512;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Image canvas unavailable.");
      paintProfileCrop(context, image, crop);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
      if (!activeRef.current) return;
      if (!blob) throw new Error("Image encoding unavailable.");
      onSave(blob);
    } catch {
      if (activeRef.current) onError("Your profile image could not be prepared. Choose another image.");
    } finally {
      preparingRef.current = false;
      if (activeRef.current) setIsPreparing(false);
    }
  }
  return (
    <section className="profile-image-editor" aria-labelledby="profile-image-editor-title">
      <div className="profile-image-editor-heading">
        <div><p className="eyebrow">Profile image</p><h2 id="profile-image-editor-title">Adjust image</h2></div>
        <button className="icon-button" type="button" onClick={onCancel} disabled={isBusy} aria-label="Cancel profile image"><Icon name="close" size={18} /></button>
      </div>
      {/* Pointer dragging is an alternative to the labelled native range controls. */}
      <div className="profile-image-crop" style={{ backgroundColor: PROFILE_IMAGE_BACKGROUND }} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp} role="img" aria-label="Profile image preview">
        {/* The local object URL feeds the canvas; do not proxy/optimize private image bytes. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imageRef} src={source} alt="" onError={() => onError("Your profile image could not be opened. Choose another image.")} onLoad={event => setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} style={{ width: `${geometry?.display.width ?? 100}%`, height: `${geometry?.display.height ?? 100}%`, left: `${geometry?.display.left ?? 0}%`, top: `${geometry?.display.top ?? 0}%` }} />
      </div>
      <label className="profile-image-zoom" htmlFor="profile-image-zoom">
        <span>Zoom</span>
        <input ref={zoomRef} id="profile-image-zoom" type="range" min="0" max="200" step="5" value={zoomPercent} aria-valuetext={`${zoomPercent}%`} disabled={isBusy || !geometry} onChange={event => setZoomPercent(Number(event.target.value))} />
        <span className="profile-image-zoom-scale" aria-hidden="true"><span>0%</span><span>100%</span><span>200%</span></span>
      </label>
      <label className="profile-image-zoom" htmlFor="profile-image-horizontal">
        <span>Horizontal position</span>
        <input id="profile-image-horizontal" type="range" min="-1" max="1" step="0.1" value={canMoveX ? position.x : 0} aria-valuetext={!canMoveX || position.x === 0 ? "Centered" : `${Math.round(Math.abs(position.x) * 100)}% ${position.x > 0 ? "right" : "left"}`} disabled={isBusy || !canMoveX} onChange={event => setPosition(current => ({ ...current, x: Number(event.target.value) }))} />
      </label>
      <label className="profile-image-zoom" htmlFor="profile-image-vertical">
        <span>Vertical position</span>
        <input id="profile-image-vertical" type="range" min="-1" max="1" step="0.1" value={canMoveY ? position.y : 0} aria-valuetext={!canMoveY || position.y === 0 ? "Centered" : `${Math.round(Math.abs(position.y) * 100)}% ${position.y > 0 ? "down" : "up"}`} disabled={isBusy || !canMoveY} onChange={event => setPosition(current => ({ ...current, y: Number(event.target.value) }))} />
      </label>
      <div className="profile-image-editor-actions">
        <button className="icon-action-button" type="button" onClick={onCancel} disabled={isBusy} aria-label="Cancel profile image" title="Cancel"><Icon name="close" size={18} /></button>
        <button className="icon-action-button profile-image-save-action" type="button" onClick={() => void finalizeImage()} disabled={isBusy || !geometry || zoomPercent === 0} aria-label={isBusy ? "Saving profile image" : "Save profile image"} title={isBusy ? "Saving…" : "Save image"}><Icon name="check" size={18} /></button>
      </div>
    </section>
  );
}

function clamp(value: number, minimum: number, maximum: number) { return Math.min(Math.max(value, minimum), maximum); }

function ProfileRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="profile-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function providerLabel(provider: string) {
  return provider === "apple" ? "Apple" : provider === "google" ? "Google" : provider;
}

function ProfileState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="state-card">
      <div>
        <p className="eyebrow">My Profile</p>
        <h2>{title}</h2>
        <div className="state-card-copy">{children}</div>
      </div>
    </section>
  );
}

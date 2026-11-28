"use client";

import { useRef, useState } from "react";
import {
  attachVisualReactionMedia,
  createVisualReactionUploadUrl,
  removeImage,
  reorderImage,
  updateImageLabel,
  uploadImages,
} from "@/app/facilitator/actions";
import { createClient } from "@/lib/supabase/client";
import { resizeImageForUpload } from "@/lib/resize-image";
import type { ImageItem } from "@/lib/types";

// Must match VISUAL_REACTION_BUCKET in app/facilitator/actions.ts.
const VISUAL_REACTION_BUCKET = "visual-reaction";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const VIDEO_TYPES = ["video/mp4", "video/webm"];
// Animated GIFs go up untouched (resizing would flatten them to one frame), like video, but show as images.
const GIF_TYPE = "image/gif";
const MAX_RAW_IMAGE_SIZE = 15 * 1024 * 1024; // pre-resize guard, well under a phone photo
const MAX_VIDEO_SIZE = 50 * 1024 * 1024; // videos aren't resized, so this is the real cap

export function ImageManager({
  exerciseId,
  images,
  allowVideo = false,
  respondents = 0,
}: {
  exerciseId: string;
  images: ImageItem[];
  allowVideo?: boolean; // only visual_reaction supports motion clips today
  // How many people have already answered this exercise - only used to make
  // the remove confirmation say what's actually at stake.
  respondents?: number;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busyImageId, setBusyImageId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sorted = [...images].sort((a, b) => a.order - b.order);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);

    const allowedTypes = allowVideo ? [...IMAGE_TYPES, ...VIDEO_TYPES, GIF_TYPE] : IMAGE_TYPES;
    const files = Array.from(fileList);
    const rejected = files.filter((f) => {
      if (!allowedTypes.includes(f.type)) return true;
      return f.size > (VIDEO_TYPES.includes(f.type) || f.type === GIF_TYPE ? MAX_VIDEO_SIZE : MAX_RAW_IMAGE_SIZE);
    });
    if (rejected.length > 0) {
      setError(
        allowVideo
          ? `Skipped ${rejected.length} file(s) — only JPG/PNG/WebP under 15MB, or GIF/MP4/WebM under 50MB, are allowed.`
          : `Skipped ${rejected.length} file(s) — only JPG/PNG/WebP under 15MB are allowed.`
      );
    }
    const accepted = files.filter((f) => !rejected.includes(f));
    if (accepted.length === 0) return;

    const videoFiles = accepted.filter((f) => VIDEO_TYPES.includes(f.type) || f.type === GIF_TYPE);
    const imageFiles = accepted.filter((f) => !VIDEO_TYPES.includes(f.type) && f.type !== GIF_TYPE);

    setUploading(true);
    try {
      if (imageFiles.length > 0) {
        const resized = await Promise.all(imageFiles.map(resizeImageForUpload));
        const formData = new FormData();
        formData.set("exercise_id", exerciseId);
        resized.forEach((file) => formData.append("images", file));
        await uploadImages(formData);
      }
      // Video skips uploadImages entirely - its file bytes go straight to
      // Storage via a signed URL instead of through the Server Action's own
      // request body, which is what actually broke on a real-sized clip
      // (see createVisualReactionUploadUrl's comment in actions.ts).
      for (const file of videoFiles) {
        const isGif = file.type === GIF_TYPE;
        const extension = isGif ? "gif" : file.type === "video/webm" ? "webm" : "mp4";
        const urlFormData = new FormData();
        urlFormData.set("exercise_id", exerciseId);
        urlFormData.set("extension", extension);
        const { path, token } = await createVisualReactionUploadUrl(urlFormData);

        const supabase = createClient();
        const { error: uploadError } = await supabase.storage
          .from(VISUAL_REACTION_BUCKET)
          .uploadToSignedUrl(path, token, file);
        if (uploadError) throw uploadError;

        const attachFormData = new FormData();
        attachFormData.set("exercise_id", exerciseId);
        attachFormData.set("path", path);
        attachFormData.set("media_type", isGif ? "image" : "video");
        await attachVisualReactionMedia(attachFormData);
      }
    } catch {
      setError("Upload failed — check your connection and try again.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRemove(imageId: string) {
    // Removing deletes the stored file for good and drops the image from the
    // results; reactions already recorded for it stay in the database but
    // stop showing, so say so when people have already answered.
    const warning =
      respondents > 0
        ? `Remove this image? ${respondents} ${respondents === 1 ? "person has" : "people have"} already responded - their reactions to this image will no longer show in the results. The image file is deleted and this can't be undone.`
        : "Remove this image? The image file is deleted and this can't be undone.";
    if (!confirm(warning)) return;
    setBusyImageId(imageId);
    const formData = new FormData();
    formData.set("exercise_id", exerciseId);
    formData.set("image_id", imageId);
    try {
      await removeImage(formData);
    } finally {
      setBusyImageId(null);
    }
  }

  async function handleReorder(imageId: string, direction: -1 | 1) {
    setBusyImageId(imageId);
    const formData = new FormData();
    formData.set("exercise_id", exerciseId);
    formData.set("image_id", imageId);
    formData.set("direction", String(direction));
    try {
      await reorderImage(formData);
    } finally {
      setBusyImageId(null);
    }
  }

  async function handleLabelBlur(imageId: string, value: string) {
    const formData = new FormData();
    formData.set("exercise_id", exerciseId);
    formData.set("image_id", imageId);
    formData.set("label", value);
    await updateImageLabel(formData);
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition ${
          dragOver ? "border-brand bg-brand/5" : "border-line"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={(allowVideo ? [...IMAGE_TYPES, ...VIDEO_TYPES, GIF_TYPE] : IMAGE_TYPES).join(",")}
          onChange={(e) => handleFiles(e.target.files)}
          className="hidden"
        />
        <p className="text-sm text-white/60">
          {uploading
            ? "Uploading…"
            : allowVideo
              ? "Drag images, GIFs or short video clips here, or click to choose files"
              : "Drag images here, or click to choose files"}
        </p>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}

      {sorted.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {sorted.map((img, i) => (
            <li key={img.id} className="flex flex-col gap-1 rounded-xl border border-line p-2">
              {img.mediaType === "video" ? (
                <video
                  src={img.url}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="aspect-square w-full rounded-lg object-cover"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={img.url}
                  alt=""
                  className="aspect-square w-full rounded-lg object-cover"
                />
              )}
              <input
                type="text"
                defaultValue={img.label ?? ""}
                placeholder="Title (shown on the big screen)"
                maxLength={140}
                onBlur={(e) => handleLabelBlur(img.id, e.target.value)}
                className="w-full rounded-lg glass-field px-2 py-1.5 text-sm text-white placeholder:text-white/35 outline-none"
              />
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={i === 0 || busyImageId === img.id}
                  onClick={() => handleReorder(img.id, -1)}
                  className="text-white/60 hover:text-brand disabled:opacity-30"
                >
                  ←
                </button>
                <button
                  type="button"
                  disabled={busyImageId === img.id}
                  onClick={() => handleRemove(img.id)}
                  className="text-red-400 hover:text-red-300 disabled:opacity-30"
                >
                  Remove
                </button>
                <button
                  type="button"
                  disabled={i === sorted.length - 1 || busyImageId === img.id}
                  onClick={() => handleReorder(img.id, 1)}
                  className="text-white/60 hover:text-brand disabled:opacity-30"
                >
                  →
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

"use client";

import { CHAT_FRAMES } from "@launchreel/core/reel-chat";

/**
 * A picture attached to an Ask AI message ("make it like this": a screenshot of a caption, a look, a thumbnail), made
 * small enough to send with the request: a JPEG data URL, its long side 768 px or less, under CHAT_FRAMES.chars. Null
 * when it isn't an image the browser can read.
 */
export async function referenceImage(file: Blob): Promise<string | null> {
  if (!file.type.startsWith("image/")) return null;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;
  try {
    for (const side of [768, 640, 512, 384]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      // A transparent PNG on white, as it looks on a page.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.7]) {
        const url = canvas.toDataURL("image/jpeg", quality);
        if (url.length <= CHAT_FRAMES.chars) return url;
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}

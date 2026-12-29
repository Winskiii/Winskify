'use client';

import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import { useToast } from '@/lib/query/useToast';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { WarningNotice } from '@/components/ui/WarningTriangle';

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png']);
const PREVIEW_SIZE = 240;

export interface PlaylistCoverUploaderProps {
  playlistId: string;
  currentImageUrl?: string | null;
  onUploaded?: () => void;
  className?: string;
}

/**
 * Playlist cover uploader with client-side ≤4MB + JPEG/PNG validation,
 * square center-crop canvas preview, and multipart upload to POST /api/playlists/[id]/cover.
 */
export function PlaylistCoverUploader({
  playlistId,
  currentImageUrl,
  onUploaded,
  className = '',
}: PlaylistCoverUploaderProps) {
  const inputId = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    return () => {
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
      }
    };
  }, [previewObjectUrl]);

  // Draw square center-crop preview on canvas whenever a file is chosen
  useEffect(() => {
    if (!previewObjectUrl || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new window.Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const sx = Math.floor((img.naturalWidth - side) / 2);
      const sy = Math.floor((img.naturalHeight - side) / 2);
      ctx.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    };
    img.onerror = () => {
      setError('could not decode image preview.');
    };
    img.src = previewObjectUrl;
  }, [previewObjectUrl]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      setPreviewObjectUrl(null);
      return;
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      setSelectedFile(null);
      setPreviewObjectUrl(null);
      setError('only jpeg and png images are supported.');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setSelectedFile(null);
      setPreviewObjectUrl(null);
      setError('image must be 4 mb or smaller.');
      return;
    }

    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
    }
    setSelectedFile(file);
    setPreviewObjectUrl(URL.createObjectURL(file));
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      await apiFetch(`/api/playlists/${encodeURIComponent(playlistId)}/cover`, {
        method: 'POST',
        body: formData,
      });
      showToast('playlist cover updated');
      setSelectedFile(null);
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
        setPreviewObjectUrl(null);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      onUploaded?.();
    } catch (err) {
      setError(humanizeApiError(err));
    } finally {
      setUploading(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setError(null);
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      setPreviewObjectUrl(null);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className={`flex flex-col gap-[15px] ${className}`.trim()}>
      <div className="flex flex-col sm:flex-row items-start gap-[22px]">
        {/* Square 240×240 preview box */}
        <div className="w-[240px] h-[240px] bg-surface-white border border-steel-gray shrink-0 flex items-center justify-center overflow-hidden">
          {selectedFile ? (
            <canvas
              ref={canvasRef}
              width={PREVIEW_SIZE}
              height={PREVIEW_SIZE}
              aria-label="square crop preview of selected cover image"
              className="w-[240px] h-[240px] block"
            />
          ) : currentImageUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={currentImageUrl}
              alt="current playlist cover"
              className="w-[240px] h-[240px] object-cover block"
            />
          ) : (
            <span className="mono-label text-graphite-ink">NO COVER</span>
          )}
        </div>

        <div className="flex flex-col items-start gap-[15px] min-w-0 flex-1">
          <div className="flex flex-col gap-1">
            <label htmlFor={inputId} className="mono-label text-ink-black">
              PLAYLIST COVER
            </label>
            <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
              jpeg or png, up to 4 mb. center-cropped to 640×640 square jpeg on upload; metadata
              stripped.
            </p>
          </div>

          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png"
            onChange={handleFileChange}
            className="sr-only"
          />

          <div className="flex flex-wrap items-center gap-[15px]">
            <Button
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              <Icon name="upload" size={16} />
              <span>{selectedFile ? 'choose another image' : 'choose image'}</span>
            </Button>

            {selectedFile ? (
              <>
                <Button variant="primary" onClick={() => void handleUpload()} disabled={uploading}>
                  {uploading ? 'uploading…' : 'upload cover'}
                </Button>
                <Button variant="text" onClick={handleReset} disabled={uploading}>
                  cancel
                </Button>
              </>
            ) : null}
          </div>

          {selectedFile ? (
            <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
              selected: {selectedFile.name} ({Math.round(selectedFile.size / 1024)} kb)
            </p>
          ) : null}
        </div>
      </div>

      {error ? <WarningNotice message={error} /> : null}
    </div>
  );
}

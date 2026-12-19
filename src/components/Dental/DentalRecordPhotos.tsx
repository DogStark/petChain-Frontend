import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DentalRecordPhoto, QueuedDentalPhoto } from '@/types/dental-photo';
import { validateDentalPhoto, DENTAL_PHOTO_MAX_BYTES } from '@/utils/dentalPhotoValidation';

interface DentalRecordPhotosProps {
    examId: string;
    photos: DentalRecordPhoto[];
    /** Called once an upload succeeds. The photo is then rendered in the gallery. */
    onUploaded: (examId: string, photo: DentalRecordPhoto) => void;
    onRemove: (examId: string, photoId: string) => void;
    /**
     * Optional remote upload. When omitted the photo is attached locally only
     * (there is no dental-photo API yet).
     */
    upload?: (file: File, examId: string) => Promise<DentalRecordPhoto>;
}

const localUpload = async (file: File, examId: string): Promise<DentalRecordPhoto> => ({
    id: `dphoto-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    examId,
    fileName: file.name,
    mimeType: file.type,
    size: file.size,
    previewUrl: URL.createObjectURL(file),
    uploadedAt: new Date().toISOString(),
});

const formatSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export default function DentalRecordPhotos({
    examId,
    photos,
    onUploaded,
    onRemove,
    upload = localUpload,
}: DentalRecordPhotosProps) {
    const [queue, setQueue] = useState<QueuedDentalPhoto[]>([]);
    const [errors, setErrors] = useState<string[]>([]);
    const [isValidating, setIsValidating] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const queueRef = useRef(queue);
    const flushingRef = useRef(false);

    useEffect(() => {
        queueRef.current = queue;
    }, [queue]);

    /** Uploads queued files one at a time. Files stay queued while offline or on failure. */
    const flush = useCallback(async () => {
        if (flushingRef.current) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        flushingRef.current = true;
        try {
            for (const item of queueRef.current.filter((q) => q.status !== 'uploading')) {
                setQueue((prev) => prev.map((q) => (q.localId === item.localId ? { ...q, status: 'uploading', error: undefined } : q)));
                try {
                    const photo = await upload(item.file, item.examId);
                    onUploaded(item.examId, photo);
                    setQueue((prev) => prev.filter((q) => q.localId !== item.localId));
                } catch (err) {
                    const message = err instanceof Error ? err.message : 'Upload failed.';
                    setQueue((prev) => prev.map((q) => (q.localId === item.localId ? { ...q, status: 'failed', error: message } : q)));
                }
            }
        } finally {
            flushingRef.current = false;
        }
    }, [upload, onUploaded]);

    // Retry queued uploads when connectivity returns.
    useEffect(() => {
        const handleOnline = () => { void flush(); };
        window.addEventListener('online', handleOnline);
        return () => window.removeEventListener('online', handleOnline);
    }, [flush]);

    const handleFiles = async (files: FileList | null) => {
        if (!files || files.length === 0) return;
        setIsValidating(true);
        const results = await Promise.all(Array.from(files).map(async (file) => ({
            file,
            error: await validateDentalPhoto(file),
        })));
        setIsValidating(false);

        const rejected = results.filter((r) => r.error).map((r) => r.error as string);
        setErrors(rejected);

        const accepted = results
            .filter((r) => !r.error)
            .map((r) => ({
                localId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                examId,
                file: r.file,
                status: 'queued' as const,
            }));
        if (accepted.length > 0) {
            setQueue((prev) => [...prev, ...accepted]);
            queueRef.current = [...queueRef.current, ...accepted];
            void flush();
        }
        if (inputRef.current) inputRef.current.value = '';
    };

    const dismissQueued = (localId: string) => {
        setQueue((prev) => prev.filter((q) => q.localId !== localId));
    };

    const retryQueued = (localId: string) => {
        setQueue((prev) => prev.map((q) => (q.localId === localId ? { ...q, status: 'queued', error: undefined } : q)));
        void flush();
    };

    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

    return (
        <div className="space-y-6">
            <div className="bg-white/70 backdrop-blur-sm rounded-3xl shadow-lg p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                    <div>
                        <h3 className="font-bold text-gray-800">📷 Dental photos</h3>
                        <p className="text-xs text-gray-500">
                            JPEG, PNG or WebP · up to {DENTAL_PHOTO_MAX_BYTES / (1024 * 1024)} MB each
                        </p>
                    </div>
                    <label className="inline-flex items-center justify-center cursor-pointer bg-gradient-to-r from-blue-500 to-cyan-400 text-white font-semibold text-sm rounded-2xl px-4 py-2 shadow hover:shadow-md transition-shadow">
                        {isValidating ? 'Checking…' : 'Add photos'}
                        <input
                            ref={inputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            className="sr-only"
                            aria-label="Add dental photos"
                            onChange={(e) => { void handleFiles(e.target.files); }}
                        />
                    </label>
                </div>

                {isOffline && (
                    <p className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-2xl p-3 mb-4">
                        You&apos;re offline. Photos will upload when you reconnect.
                    </p>
                )}

                {errors.length > 0 && (
                    <ul role="alert" className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-2xl p-3 mb-4 space-y-1">
                        {errors.map((msg, i) => <li key={i}>{msg}</li>)}
                    </ul>
                )}

                {queue.length > 0 && (
                    <ul className="space-y-2 mb-4" aria-label="Photos waiting to upload">
                        {queue.map((q) => (
                            <li key={q.localId} className="flex items-center justify-between gap-3 bg-gray-50 rounded-2xl p-3 text-sm">
                                <span className="truncate">
                                    {q.file.name} · {formatSize(q.file.size)}
                                </span>
                                <span className="flex items-center gap-2 shrink-0">
                                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${q.status === 'failed' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>
                                        {q.status === 'failed' ? `Failed${q.error ? `: ${q.error}` : ''}` : q.status === 'uploading' ? 'Uploading…' : 'Queued'}
                                    </span>
                                    {q.status === 'failed' && (
                                        <button type="button" onClick={() => retryQueued(q.localId)} className="text-xs font-semibold text-blue-700 hover:underline">
                                            Retry
                                        </button>
                                    )}
                                    {q.status !== 'uploading' && (
                                        <button type="button" onClick={() => dismissQueued(q.localId)} className="text-xs font-semibold text-gray-500 hover:underline">
                                            Remove
                                        </button>
                                    )}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}

                {photos.length === 0 ? (
                    <div className="text-center py-10 text-gray-400 text-sm">No photos attached to this exam yet.</div>
                ) : (
                    <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4" aria-label="Attached dental photos">
                        {photos.map((p) => (
                            <li key={p.id} className="group relative bg-gray-50 rounded-2xl overflow-hidden shadow-sm">
                                <a href={p.previewUrl} target="_blank" rel="noopener noreferrer" className="block aspect-square">
                                    <img src={p.previewUrl} alt={`Dental photo: ${p.fileName}`} className="w-full h-full object-cover" />
                                </a>
                                <div className="p-2 text-xs text-gray-600 flex items-center justify-between gap-2">
                                    <span className="truncate" title={p.fileName}>{p.fileName}</span>
                                    <button
                                        type="button"
                                        onClick={() => onRemove(examId, p.id)}
                                        className="font-semibold text-red-600 hover:underline shrink-0"
                                    >
                                        Delete
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}

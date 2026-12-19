/** A photo attached to a dental exam (e.g. X-ray, before/after image). */
export interface DentalRecordPhoto {
  id: string;
  examId: string;
  fileName: string;
  mimeType: string;
  size: number;
  /** Object URL (or remote URL) used to render the thumbnail. */
  previewUrl: string;
  uploadedAt: string;
}

export type DentalPhotoQueueStatus = 'queued' | 'uploading' | 'failed';

/** An attachment waiting to be uploaded; kept until the upload succeeds. */
export interface QueuedDentalPhoto {
  localId: string;
  examId: string;
  file: File;
  status: DentalPhotoQueueStatus;
  error?: string;
}

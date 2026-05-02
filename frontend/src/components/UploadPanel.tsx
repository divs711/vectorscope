type UploadPanelProps = {
  documentName: string;
  isUploading: boolean;
  progress: number;
  onUpload: (file: File) => void;
};

export function UploadPanel({
  documentName,
  isUploading,
  progress,
  onUpload,
}: UploadPanelProps) {
  return (
    <div className="upload-panel">
      <label className="upload-trigger">
        <input
          type="file"
          accept="application/pdf"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              onUpload(file);
              event.target.value = "";
            }
          }}
        />
        <span>{isUploading ? "Streaming PDF..." : "Upload PDF"}</span>
      </label>
      <div className="upload-meta">
        <span className="upload-name">{documentName || "No document loaded"}</span>
        <span className="upload-progress">{isUploading ? `${progress}%` : "Ready"}</span>
      </div>
      <div className="progress-track" aria-hidden="true">
        <div className="progress-fill" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}


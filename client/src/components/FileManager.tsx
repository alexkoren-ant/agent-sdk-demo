import React, { useRef } from 'react';
import { FileInfo } from '../types';

interface Props {
  files: FileInfo[];
  onUpload: (name: string, content: string) => void;
  onDelete: (name: string) => void;
}

export default function FileManager({ files, onUpload, onDelete }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files;
    if (!selectedFiles) return;

    Array.from(selectedFiles).forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = (reader.result as string).split(',')[1];
        onUpload(file.name, base64);
      };
      reader.readAsDataURL(file);
    });

    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const formatSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-slate-300">Context Files</h3>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="text-xs px-2 py-1 bg-slate-600 hover:bg-slate-500 text-slate-300 rounded transition-colors"
        >
          + Upload
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>

      {files.length === 0 && (
        <div className="text-sm text-slate-500 text-center py-4">No files uploaded.</div>
      )}

      {files.map(file => (
        <div
          key={file.name}
          className="flex items-center justify-between p-2.5 mb-1.5 bg-slate-700/50 rounded border border-slate-600"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-slate-400 text-sm">&#128196;</span>
            <span className="text-sm text-slate-300 truncate">{file.name}</span>
            <span className="text-xs text-slate-500 flex-shrink-0">{formatSize(file.size)}</span>
          </div>
          <button
            onClick={() => onDelete(file.name)}
            className="text-slate-400 hover:text-red-400 text-xs px-1 flex-shrink-0"
          >
            &times;
          </button>
        </div>
      ))}
    </div>
  );
}

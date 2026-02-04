import React, { useRef, useState } from 'react';
import { SkillInfo } from '../types';

interface Props {
  skills: SkillInfo[];
  onAdd: (zipBase64: string) => void;
  onDelete: (name: string) => void;
}

export default function SkillEditor({ skills, onAdd, onDelete }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setUploading(true);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const base64 = btoa(
        new Uint8Array(arrayBuffer).reduce((data, byte) => data + String.fromCharCode(byte), '')
      );
      onAdd(base64);
    } catch (err: any) {
      setError(err.message || 'Failed to upload skill');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-slate-300">Skills</h3>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="text-xs px-2 py-1 bg-slate-600 hover:bg-slate-500 text-slate-300 rounded transition-colors disabled:opacity-50"
        >
          {uploading ? 'Uploading...' : '+ Upload ZIP'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".zip"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {error && (
        <div className="mb-3 p-2 bg-red-900/30 border border-red-700 rounded text-xs text-red-300">
          {error}
        </div>
      )}

      {skills.length === 0 && (
        <div className="text-sm text-slate-500 text-center py-4">
          No skills configured. Upload a .zip containing a SKILL.md with YAML frontmatter.
        </div>
      )}

      {skills.map(skill => (
        <div key={skill.name} className="mb-3 p-3 bg-slate-700/50 rounded-lg border border-slate-600">
          <div className="flex items-center justify-between mb-1">
            <span className="text-sm font-mono text-slate-300">{skill.name}</span>
            <button
              onClick={() => onDelete(skill.name)}
              className="text-xs px-2 py-1 text-slate-400 hover:text-red-400"
            >
              Delete
            </button>
          </div>
          {skill.description && (
            <p className="text-xs text-slate-400 mb-1">{skill.description}</p>
          )}
          <p className="text-xs text-slate-500">{skill.fileCount} file{skill.fileCount !== 1 ? 's' : ''}</p>
        </div>
      ))}
    </div>
  );
}

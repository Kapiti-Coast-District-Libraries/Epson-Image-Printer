import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { currentLibrary } from './library';
import { Upload, CheckCircle2, AlertCircle, RefreshCw, Send, X } from 'lucide-react';

import '@fontsource/fredoka/700.css';
import '@fontsource/pacifico/400.css';
import '@fontsource/bangers/400.css';
import '@fontsource/caveat-brush/400.css';

// Fun fonts for the message (all include macrons for te reo Māori). The first is the default.
const FONTS = [
  { id: 'bubbly', label: 'Bubbly', css: '700 {size}px "Fredoka"', size: 38, lineH: 46 },
  { id: 'fancy', label: 'Fancy', css: '400 {size}px "Pacifico"', size: 34, lineH: 54 },
  { id: 'comic', label: 'Comic', css: '400 {size}px "Bangers"', size: 44, lineH: 50 },
  { id: 'brush', label: 'Brush', css: '400 {size}px "Caveat Brush"', size: 44, lineH: 48 },
  { id: 'plain', label: 'Plain', css: 'bold {size}px Arial, Helvetica, sans-serif', size: 32, lineH: 40 },
];
type FontChoice = typeof FONTS[number];

const PRINT_WIDTH = 576; // the receipt printer's width in dots (80mm paper)
const MAX_NOTE = 150;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That photo could not be opened. Try another one.'));
    img.src = src;
  });
}

/** Breaks the message into lines that fit the paper, keeping any line breaks the person typed. */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= maxWidth || !line) {
        line = next;
      } else {
        lines.push(line);
        line = word;
      }
      // A single very long word: split it across lines.
      while (ctx.measureText(line).width > maxWidth && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxWidth) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines;
}

/** The photo at printer width, with the message (if any) written underneath. */
async function composePhoto(src: string, note: string, fontChoice: FontChoice = FONTS[0]): Promise<HTMLCanvasElement> {
  const img = await loadImage(src);
  const font = fontChoice.css.replace('{size}', String(fontChoice.size));
  // Web fonts only download when first used: make sure it is here before drawing with it.
  if (note.trim()) await document.fonts.load(font, note).catch(() => undefined);
  const photoH = Math.round(img.height * (PRINT_WIDTH / img.width));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const lineH = fontChoice.lineH, pad = 24;
  ctx.font = font;
  const lines = note.trim() ? wrapText(ctx, note.trim(), PRINT_WIDTH - pad * 2) : [];
  const textH = lines.length ? pad * 2 + lines.length * lineH : 0;

  canvas.width = PRINT_WIDTH;
  canvas.height = photoH + textH;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, PRINT_WIDTH, photoH);

  if (lines.length) {
    ctx.fillStyle = '#000';
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, PRINT_WIDTH / 2, photoH + pad + lineH * (i + 0.5)));
  }
  return canvas;
}

export function UploadPage() {
  const library = currentLibrary();
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [fontId, setFontId] = useState(FONTS[0].id);
  const fontChoice = FONTS.find((f) => f.id === fontId) ?? FONTS[0];

  // Free the photo's memory when it is swapped or the page closes.
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);

  // Redraw the preview as the message is typed.
  useEffect(() => {
    if (!photoUrl) { setPreview(null); return; }
    let cancelled = false;
    const t = setTimeout(() => {
      composePhoto(photoUrl, note, fontChoice)
        .then((c) => { if (!cancelled) setPreview(c.toDataURL('image/jpeg', 0.85)); })
        .catch((err) => { if (!cancelled) setMessage({ type: 'error', text: err.message }); });
    }, 150);
    return () => { cancelled = true; clearTimeout(t); };
  }, [photoUrl, note, fontChoice]);

  const handleChoose = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = ''; // so the same photo can be chosen again later
    if (!chosen) return;
    setMessage(null);
    setFile(chosen);
    setPhotoUrl(URL.createObjectURL(chosen));
  };

  const startOver = () => {
    setFile(null);
    setPhotoUrl(null);
    setNote('');
  };

  const handleSend = async () => {
    if (!file || !photoUrl) return;
    setUploading(true);
    setMessage(null);

    try {
      // With a message, send the photo with the message drawn on; without one, send the photo as it is.
      let body: Blob = file;
      let fileExt = file.name.split('.').pop() || 'jpg';
      if (note.trim()) {
        const canvas = await composePhoto(photoUrl, note, fontChoice);
        body = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not prepare the photo.'))), 'image/jpeg', 0.95));
        fileExt = 'jpg';
      }
      const fileName = `${Math.random().toString(36).substring(2)}_${Date.now()}.${fileExt}`;
      const filePath = `${fileName}`;

      // Upload image to Supabase Storage bucket 'uploads'
      const { error: uploadError } = await supabase.storage
        .from('uploads')
        .upload(filePath, body, { contentType: body.type || undefined });

      if (uploadError) throw uploadError;

      // Get Public URL
      const { data: publicUrlData } = supabase.storage
        .from('uploads')
        .getPublicUrl(filePath);

      const publicUrl = publicUrlData.publicUrl;

      // Insert into print_queue table
      const { error: dbError } = await supabase
        .from('print_queue')
        .insert([{ image_url: publicUrl, printed: false, library: library.id }]);

      if (dbError) throw dbError;

      setMessage({ type: 'success', text: `Sent to the printer at ${library.name} Library!` });
      startOver();
    } catch (err: any) {
      console.error('Upload Error:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to upload image.' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0D0E10] text-[#FFFFFF] font-sans flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full bg-[#131417] border border-white/10 rounded-3xl p-8 space-y-6 shadow-2xl text-center">
        <div className="w-16 h-16 bg-[#FF4444] rounded-2xl flex items-center justify-center mx-auto shadow-[0_0_20px_rgba(255,68,68,0.4)]">
          <Upload className="w-8 h-8 text-white" />
        </div>

        <div>
          <h1 className="text-2xl font-bold tracking-tight">Upload Image</h1>
          <p className="text-xs text-[#8E9299] font-mono mt-1 uppercase tracking-widest">
            Prints at {library.name} Library
          </p>
        </div>

        {!photoUrl ? (
          <label className="block cursor-pointer">
            <div className="py-12 px-6 border-2 border-dashed border-white/20 hover:border-[#FF4444] rounded-2xl bg-white/5 transition-all flex flex-col items-center justify-center gap-3">
              <Upload className="w-8 h-8 text-[#8E9299]" />
              <span className="text-xs font-mono uppercase tracking-widest text-white/80">Choose Photo</span>
            </div>
            <input
              type="file"
              accept="image/*"
              onChange={handleChoose}
              className="hidden"
            />
          </label>
        ) : (
          <div className="space-y-4 text-left">
            <div className="bg-white rounded-xl p-2 max-h-[45vh] overflow-auto">
              {preview
                ? <img src={preview} alt="How your print will look" className="w-full" />
                : <div className="h-40 flex items-center justify-center"><RefreshCw className="w-6 h-6 text-black/40 animate-spin" /></div>}
            </div>

            <label className="block space-y-2">
              <span className="text-xs font-mono uppercase tracking-widest text-[#8E9299]">
                Add a message (optional)
              </span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, MAX_NOTE))}
                maxLength={MAX_NOTE}
                rows={3}
                placeholder="e.g. Happy birthday Nana!"
                disabled={uploading}
                className="w-full rounded-xl bg-white/5 border border-white/20 focus:border-[#FF4444] outline-none p-3 text-base text-white placeholder:text-white/30 resize-none"
              />
              <span className="block text-right text-[10px] font-mono text-white/40">{note.length}/{MAX_NOTE}</span>
            </label>

            <div className="space-y-2">
              <span className="block text-xs font-mono uppercase tracking-widest text-[#8E9299]">Message style</span>
              <div className="flex flex-wrap gap-2">
                {FONTS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFontId(f.id)}
                    disabled={uploading}
                    style={{ font: f.css.replace('{size}', '18') }}
                    className={`px-3 py-1.5 rounded-lg border transition-all ${
                      f.id === fontId ? 'bg-[#FF4444] border-[#FF4444] text-white' : 'border-white/20 text-white/80'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={startOver}
                disabled={uploading}
                className="flex-1 py-3 rounded-xl border border-white/20 text-xs font-mono uppercase tracking-widest text-white/80 flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <X className="w-4 h-4" /> Change photo
              </button>
              <button
                onClick={handleSend}
                disabled={uploading || !preview}
                className="flex-[2] py-3 rounded-xl bg-[#FF4444] text-xs font-mono uppercase tracking-widest text-white font-bold flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {uploading
                  ? <><RefreshCw className="w-4 h-4 animate-spin" /> Sending...</>
                  : <><Send className="w-4 h-4" /> Send to printer</>}
              </button>
            </div>
          </div>
        )}

        {message && (
          <div className={`p-4 rounded-xl flex items-center justify-center gap-2 text-xs font-mono uppercase tracking-wider ${
            message.type === 'success' ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-500' : 'bg-red-500/10 border border-red-500/20 text-red-500'
          }`}>
            {message.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            {message.text}
          </div>
        )}
      </div>
    </div>
  );
}

export default UploadPage;

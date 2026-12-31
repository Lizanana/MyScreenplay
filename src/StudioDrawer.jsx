import React, { useState } from 'react';
import { cleanCharName } from './parser';

export default function StudioDrawer({
  open, onClose, tab, setTab,
  projects, activeProject, setActiveProjectId,
  createProject, cloneProject, deleteProject, updateProject,
  onImportFile, onExportPDF, onExportFDX, onExportFountain, onExportTXT, onExportJSON,
  onUndo, onRedo, canUndo, canRedo,
  onCutLine, onCopyLine, onPasteLine, hasClipboard,
  onDuplicateLine, onSplitLine, onDeleteLine, onMoveLine,
  onFindReplace, onRenameCharacter, onClearScript,
  revMode, setRevMode, showSceneNumbers, setShowSceneNumbers,
  typewriterMode, setTypewriterMode, goalEnabled, setGoalEnabled,
  dailyGoal, setDailyGoal, stats, setViewMode
}) {
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [oldChar, setOldChar] = useState('');
  const [newChar, setNewChar] = useState('');

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex">
      <div className="w-76 max-w-[85vw] bg-[#26323d] text-gray-100 h-full flex flex-col shadow-2xl border-r border-gray-700">
        <div className="p-3.5 bg-[#1d2730] flex items-center justify-between border-b border-gray-700">
          <span className="font-bold text-sm text-amber-400">Studio Menu</span>
          <button onClick={onClose} className="text-gray-300 text-lg px-2">✕</button>
        </div>

        <div className="grid grid-cols-4 bg-[#1f2933] border-b border-gray-700 text-[11px]">
          {[
            { id: 'file', label: 'File' },
            { id: 'edit', label: 'Edit' },
            { id: 'notes', label: 'Notes' },
            { id: 'stats', label: 'Stats' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`py-2.5 font-semibold ${tab === t.id ? 'text-amber-400 border-b-2 border-amber-400 bg-[#26323d]' : 'text-gray-400'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
          {tab === 'file' && (
            <>
              <div className="font-bold text-amber-400">ACTIVE SCRIPT</div>
              <input
                type="text"
                value={activeProject.title}
                onChange={(e) => updateProject((p) => ({ ...p, title: e.target.value.toUpperCase() }))}
                className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-2 font-bold"
              />
              <div className="grid grid-cols-3 gap-1.5">
                <button onClick={createProject} className="bg-amber-500 text-black font-semibold py-2 rounded">+ New</button>
                <button onClick={cloneProject} className="bg-[#1a222a] border border-gray-600 py-2 rounded">Clone</button>
                <button onClick={deleteProject} className="bg-red-950/60 border border-red-800 text-red-300 py-2 rounded">Delete</button>
              </div>

              <div className="pt-2 border-t border-gray-700 space-y-1.5">
                <div className="font-bold text-amber-400">IMPORT & EXPORT</div>
                <label className="block w-full text-center bg-emerald-600 text-white font-semibold py-2 rounded cursor-pointer">
                  📂 Import PDF / FDX / Fountain / TXT
                  <input type="file" onChange={onImportFile} className="hidden" />
                </label>
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button onClick={onExportPDF} className="bg-amber-500/20 text-amber-300 font-semibold py-2 rounded">🖨️ Export PDF</button>
                  <button onClick={onExportFDX} className="bg-[#1a222a] border border-gray-600 py-2 rounded">💾 Export .FDX</button>
                  <button onClick={onExportFountain} className="bg-[#1a222a] border border-gray-600 py-2 rounded">📝 .Fountain</button>
                  <button onClick={onExportTXT} className="bg-[#1a222a] border border-gray-600 py-2 rounded">📄 Plain .TXT</button>
                </div>
                <button onClick={onExportJSON} className="w-full bg-[#1a222a] border border-gray-600 py-1.5 rounded text-gray-300">
                  📦 Download JSON Backup
                </button>
              </div>

              <div className="pt-2 border-t border-gray-700 space-y-2">
                <div className="font-bold text-amber-400">TITLE PAGE & WATERMARK</div>
                <input
                  type="text"
                  placeholder="Written by (Author)"
                  value={activeProject.author || ''}
                  onChange={(e) => updateProject((p) => ({ ...p, author: e.target.value }))}
                  className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Watermark (e.g. CONFIDENTIAL)"
                  value={activeProject.watermark || ''}
                  onChange={(e) => updateProject((p) => ({ ...p, watermark: e.target.value.toUpperCase() }))}
                  className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Custom Header Text"
                  value={activeProject.headerText || ''}
                  onChange={(e) => updateProject((p) => ({ ...p, headerText: e.target.value }))}
                  className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-1.5"
                />
              </div>

              <div className="pt-2 border-t border-gray-700">
                <div className="text-gray-400 mb-1.5">Your Projects ({projects.length})</div>
                {projects.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => { setActiveProjectId(p.id); onClose(); }}
                    className={`w-full text-left px-2.5 py-2 rounded mb-1 ${p.id === activeProject.id ? 'bg-amber-500/20 text-amber-300 font-bold' : 'hover:bg-white/5'}`}
                  >
                    {p.title}
                  </button>
                ))}
              </div>
            </>
          )}

          {tab === 'edit' && (
            <>
              <div className="font-bold text-amber-400">HISTORY & CLIPBOARD</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button onClick={onUndo} disabled={!canUndo} className="bg-[#1a222a] border border-gray-600 py-2 rounded disabled:opacity-40">↶ Undo</button>
                <button onClick={onRedo} disabled={!canRedo} className="bg-[#1a222a] border border-gray-600 py-2 rounded disabled:opacity-40">↷ Redo</button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button onClick={onCutLine} className="bg-[#1a222a] border border-gray-600 py-2 rounded">✂️ Cut</button>
                <button onClick={onCopyLine} className="bg-[#1a222a] border border-gray-600 py-2 rounded">📋 Copy</button>
                <button onClick={onPasteLine} disabled={!hasClipboard} className="bg-[#1a222a] border border-gray-600 py-2 rounded disabled:opacity-40">📌 Paste</button>
              </div>

              <div className="pt-2 border-t border-gray-700 space-y-1.5">
                <div className="font-bold text-amber-400">LINE OPERATIONS</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button onClick={onSplitLine} className="bg-amber-500/20 text-amber-300 font-semibold py-2 rounded">⚡ Split Line</button>
                  <button onClick={onDuplicateLine} className="bg-[#1a222a] border border-gray-600 py-2 rounded">⧉ Duplicate</button>
                  <button onClick={() => onMoveLine(-1)} className="bg-[#1a222a] border border-gray-600 py-2 rounded">↑ Move Up</button>
                  <button onClick={() => onMoveLine(1)} className="bg-[#1a222a] border border-gray-600 py-2 rounded">↓ Move Down</button>
                </div>
                <button onClick={onDeleteLine} className="w-full bg-red-950/50 border border-red-800 text-red-300 py-1.5 rounded">🗑️ Delete Selected Line</button>
              </div>

              <div className="pt-2 border-t border-gray-700 space-y-1.5">
                <div className="font-bold text-amber-400">FIND & REPLACE</div>
                <input type="text" placeholder="Find..." value={findText} onChange={(e) => setFindText(e.target.value)} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-1.5" />
                <input type="text" placeholder="Replace with..." value={replaceText} onChange={(e) => setReplaceText(e.target.value)} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-1.5" />
                <button onClick={() => onFindReplace(findText, replaceText)} className="w-full bg-amber-500 text-black font-semibold py-1.5 rounded">Replace All</button>
              </div>

              <div className="pt-2 border-t border-gray-700 space-y-1.5">
                <div className="font-bold text-amber-400">RENAME CHARACTER</div>
                <input type="text" placeholder="Current name" value={oldChar} onChange={(e) => setOldChar(e.target.value)} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-1.5 uppercase" />
                <input type="text" placeholder="New name" value={newChar} onChange={(e) => setNewChar(e.target.value)} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-1.5 uppercase" />
                <button onClick={() => { onRenameCharacter(cleanCharName(oldChar), cleanCharName(newChar)); setOldChar(''); setNewChar(''); }} className="w-full bg-emerald-600 text-white font-semibold py-1.5 rounded">Rename Everywhere</button>
              </div>

              <div className="pt-2 border-t border-gray-700 space-y-1.5">
                <label className="flex items-center justify-between"><span>Revision Marks (*)</span><input type="checkbox" checked={revMode} onChange={(e) => setRevMode(e.target.checked)} /></label>
                <label className="flex items-center justify-between"><span>Scene Numbers</span><input type="checkbox" checked={showSceneNumbers} onChange={(e) => setShowSceneNumbers(e.target.checked)} /></label>
                <label className="flex items-center justify-between"><span>Typewriter Centering</span><input type="checkbox" checked={typewriterMode} onChange={(e) => setTypewriterMode(e.target.checked)} /></label>
                <label className="flex items-center justify-between"><span>Daily Word Goal</span><input type="checkbox" checked={goalEnabled} onChange={(e) => setGoalEnabled(e.target.checked)} /></label>
                {goalEnabled && (
                  <input type="number" value={dailyGoal} onChange={(e) => setDailyGoal(Number(e.target.value) || 500)} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2 py-1" />
                )}
                <button onClick={onClearScript} className="w-full mt-2 bg-red-950/70 border border-red-800 text-red-300 py-1.5 rounded">Clear Entire Script</button>
              </div>
            </>
          )}

          {tab === 'notes' && (
            <div className="space-y-2">
              <div className="font-bold text-amber-400">PRIVATE SCRATCHPAD</div>
              <button onClick={() => { setViewMode('cards'); onClose(); }} className="w-full bg-[#1a222a] border border-gray-600 py-2 rounded font-semibold">🗂️ Open Index Cards Board</button>
              <textarea
                rows={13}
                value={activeProject.privatePad || ''}
                onChange={(e) => updateProject((p) => ({ ...p, privatePad: e.target.value }))}
                placeholder="Jot private story notes, beats, or character arcs..."
                className="w-full bg-[#1a222a] border border-gray-600 rounded p-2.5 leading-relaxed"
              />
            </div>
          )}

          {tab === 'stats' && (
            <div className="space-y-3">
              <div className="font-bold text-amber-400">SCRIPT REPORT</div>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-[#1a222a] p-2.5 rounded"><div className="text-gray-400">Pages (est.)</div><div className="text-lg font-bold">{stats.pages}</div></div>
                <div className="bg-[#1a222a] p-2.5 rounded"><div className="text-gray-400">Words</div><div className="text-lg font-bold">{stats.words}</div></div>
                <div className="bg-[#1a222a] p-2.5 rounded"><div className="text-gray-400">Scenes</div><div className="text-lg font-bold">{stats.scenes}</div></div>
                <div className="bg-[#1a222a] p-2.5 rounded"><div className="text-gray-400">Characters</div><div className="text-lg font-bold">{stats.characters.length}</div></div>
              </div>
              {stats.characters.length > 0 && (
                <div>
                  <div className="text-gray-400 mb-1">Cast List:</div>
                  <div className="flex flex-wrap gap-1">
                    {stats.characters.map((c) => <span key={c} className="bg-[#1a222a] px-2 py-0.5 rounded">{c}</span>)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="flex-1 bg-black/50" onClick={onClose} />
    </div>
  );
}

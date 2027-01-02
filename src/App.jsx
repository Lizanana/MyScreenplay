import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createClient } from '@supabase/supabase-js';
import { cleanCharName, parseRawScriptText, parseUploadedFile } from './parser';
import StudioDrawer from './StudioDrawer';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

const LINE_TYPES = [
  { id: 'scene', label: 'Scene' },
  { id: 'action', label: 'Action' },
  { id: 'character', label: 'Character' },
  { id: 'parenthetical', label: 'Parens' },
  { id: 'dialogue', label: 'Dialogue' },
  { id: 'dual', label: 'Dual' },
  { id: 'transition', label: 'Transition' },
];

const DEFAULT_LINES = [
  { id: '1', type: 'scene', text: 'INT. COFFEE SHOP - DAY' },
  { id: '2', type: 'action', text: 'Rain streaks down the window.' },
  { id: '3', type: 'character', text: 'MAYA' },
  { id: '4', type: 'parenthetical', text: '(softly)' },
  { id: '5', type: 'dialogue', text: 'One line at a time.' },
];

export default function App() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [projects, setProjects] = useState(() => {
    try {
      const saved = localStorage.getItem('screenplay_studio_projects_v2');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [{ id: 'default-proj', title: 'UNTITLED SCREENPLAY', author: '', watermark: '', headerText: '', privatePad: '', lines: DEFAULT_LINES }];
  });

  const [activeProjectId, setActiveProjectId] = useState(() => projects[0]?.id || 'default-proj');
  const [activeLineId, setActiveLineId] = useState('1');
  const [history, setHistory] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [clipboardLine, setClipboardLine] = useState(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState('file');
  const [viewMode, setViewMode] = useState('script');
  const [syncStatus, setSyncStatus] = useState('offline');
  const [revMode, setRevMode] = useState(false);
  const [showSceneNumbers, setShowSceneNumbers] = useState(true);
  const [typewriterMode, setTypewriterMode] = useState(false);
  const [goalEnabled, setGoalEnabled] = useState(false);
  const [dailyGoal, setDailyGoal] = useState(500);
  const [toast, setToast] = useState('');

  const inputRefs = useRef({});
  const saveTimerRef = useRef(null);

  const activeProject = useMemo(() => projects.find((p) => p.id === activeProjectId) || projects[0], [projects, activeProjectId]);
  const lines = activeProject?.lines || DEFAULT_LINES;

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_e, sess) => setSession(sess));
    return () => listener?.subscription?.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session?.user) return;
    (async () => {
      try {
        const { data, error } = await supabase.from('screenplays').select('*').eq('user_id', session.user.id).order('updated_at', { ascending: false });
        if (!error && data?.length) {
          const mapped = data.map((r) => ({ id: r.id, title: r.title || 'UNTITLED SCREENPLAY', author: r.author || '', watermark: '', headerText: '', privatePad: r.private_pad || '', lines: Array.isArray(r.content) && r.content.length ? r.content : DEFAULT_LINES }));
          setProjects(mapped);
          setActiveProjectId(mapped[0].id);
          setSyncStatus('synced');
        }
      } catch (e) { setSyncStatus('offline'); }
    })();
  }, [session]);

  useEffect(() => {
    try { localStorage.setItem('screenplay_studio_projects_v2', JSON.stringify(projects)); } catch (e) {}
    if (!supabase || !session?.user || !activeProject) return;
    setSyncStatus('saving');
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try {
        const { error } = await supabase.from('screenplays').upsert({ id: activeProject.id, user_id: session.user.id, title: activeProject.title, content: activeProject.lines, updated_at: new Date().toISOString() });
        setSyncStatus(error ? 'offline' : 'synced');
      } catch (e) { setSyncStatus('offline'); }
    }, 1200);
  }, [projects, session]);

  const computedLines = useMemo(() => {
    let lastSpeaker = null;
    let sceneCount = 0;
    return lines.map((line) => {
      if (line.type === 'scene') { lastSpeaker = null; sceneCount += 1; return { ...line, sceneNumber: sceneCount }; }
      if (line.type === 'character') {
        const base = cleanCharName(line.text);
        const isContd = base.length > 0 && lastSpeaker === base;
        if (base.length > 0) lastSpeaker = base;
        return { ...line, displayChar: base ? (isContd ? `${base} (CONT'D)` : base) : '' };
      }
      return line;
    });
  }, [lines]);

  const stats = useMemo(() => {
    const words = lines.reduce((acc, l) => acc + (l.text.trim() ? l.text.trim().split(/\s+/).length : 0), 0);
    const totalVisualLines = lines.reduce((acc, l) => acc + Math.ceil((l.text.length || 1) / (l.type === 'dialogue' ? 35 : 60)) + (l.type === 'scene' || l.type === 'character' ? 1 : 0), 0);
    const pages = Math.max(1, Math.ceil(totalVisualLines / 55));
    const scenes = lines.filter((l) => l.type === 'scene').length;
    const characters = Array.from(new Set(lines.filter((l) => l.type === 'character').map((l) => cleanCharName(l.text)).filter(Boolean)));
    return { words, pages, scenes, characters };
  }, [lines]);

  const updateProject = (updater) => setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? updater(p) : p)));
  const commitLines = (newLines) => { setHistory((h) => [...h.slice(-29), lines]); setRedoStack([]); updateProject((p) => ({ ...p, lines: newLines })); };

  const focusLine = (id, pos = null) => {
    setActiveLineId(id);
    setTimeout(() => {
      const el = inputRefs.current[id];
      if (el) {
        el.focus();
        if (pos !== null && el.setSelectionRange) el.setSelectionRange(pos, pos);
        if (typewriterMode) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 20);
  };

  const handleSelectType = (typeId) => {
    const targetId = activeLineId || lines[lines.length - 1]?.id;
    if (!targetId) return;
    if (typeId === 'dual') {
      const updated = lines.map((l) => (l.id === targetId ? { ...l, dual: !l.dual } : l));
      commitLines(updated);
      showToast('Toggled Dual Dialogue');
      return;
    }
    const updated = lines.map((l) => {
      if (l.id !== targetId) return l;
      let nextText = l.text;
      if (typeId === 'parenthetical') nextText = `(${nextText.replace(/^\(|\)$/g, '').trim()})`;
      else if (['scene', 'character', 'transition'].includes(typeId)) nextText = nextText.toUpperCase();
      return { ...l, type: typeId, text: nextText, revised: revMode ? true : l.revised };
    });
    commitLines(updated);
    if (typeId === 'parenthetical') {
      const obj = updated.find((l) => l.id === targetId);
      focusLine(targetId, obj && obj.text.length > 2 ? obj.text.length - 1 : 1);
    } else focusLine(targetId);
  };
  const handleSplitLine = () => {
    const idx = lines.findIndex((l) => l.id === activeLineId);
    if (idx < 0) return;
    const target = lines[idx];
    let pieces = [];
    if (target.text.includes('\n')) {
      pieces = parseRawScriptText(target.text);
    } else {
      const el = inputRefs.current[target.id];
      const cursor = el?.selectionStart || 0;
      if (cursor > 0 && cursor < target.text.length) {
        pieces = [
          { id: String(Date.now() + 1), type: target.type, text: target.text.slice(0, cursor).trim() },
          ...parseRawScriptText(target.text.slice(cursor)),
        ].filter((p) => p.text);
      }
    }
    if (pieces.length <= 1) return showToast('Tap inside text where you want to split');
    const next = [...lines];
    next.splice(idx, 1, ...pieces);
    commitLines(next);
    focusLine(pieces[0].id);
    showToast(`Split into ${pieces.length} lines!`);
  };

  const addLineAfter = (afterId, customType = null) => {
    const idx = lines.findIndex((l) => l.id === afterId);
    const cur = lines[idx];
    const map = { scene: 'action', action: 'action', character: 'dialogue', parenthetical: 'dialogue', dialogue: 'action', transition: 'scene' };
    const newType = customType || (cur ? map[cur.type] || 'action' : 'action');
    const newId = String(Date.now() + Math.random());
    const next = [...lines];
    next.splice(idx + 1, 0, { id: newId, type: newType, text: newType === 'parenthetical' ? '()' : '', revised: revMode });
    commitLines(next);
    focusLine(newId, newType === 'parenthetical' ? 1 : 0);
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      showToast('Importing file...');
      const imported = await parseUploadedFile(file);
      if (imported?.length) {
        commitLines(imported);
        setSidebarOpen(false);
        showToast(`Imported ${imported.length} lines!`);
      } else showToast('No readable script text found');
    } catch (err) {
      showToast('Import error: try .TXT, .FDX, or .PDF');
    }
    e.target.value = '';
  };

  const downloadText = (content, ext, mime = 'text/plain') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeProject.title || 'screenplay').toLowerCase().replace(/\s+/g, '_')}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportFDX = () => {
    const map = { scene: 'Scene Heading', action: 'Action', character: 'Character', parenthetical: 'Parenthetical', dialogue: 'Dialogue', transition: 'Transition' };
    const paras = computedLines.map((l) => `    <Paragraph Type="${map[l.type] || 'Action'}"><Text>${(l.displayChar || l.text).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</Text></Paragraph>`).join('\n');
    downloadText(`<?xml version="1.0" encoding="UTF-8"?>\n<FinalDraft DocumentType="Script" Template="No" Version="1">\n  <Content>\n${paras}\n  </Content>\n</FinalDraft>`, 'fdx', 'application/xml');
    showToast('Exported .FDX');
  };

  const exportFountain = () => {
    downloadText(computedLines.map((l) => (l.type === 'transition' ? `> ${l.text}` : l.displayChar || l.text)).join('\n\n'), 'fountain');
    showToast('Exported .Fountain');
  };

  const exportTXT = () => {
    downloadText(computedLines.map((l) => l.displayChar || l.text).join('\n\n'), 'txt');
    showToast('Exported .TXT');
  };

  useEffect(() => {
    Object.values(inputRefs.current).forEach((el) => {
      if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
    });
  }, [lines, viewMode]);

  if (supabase && !session) {
    return (
      <div className="min-h-screen bg-[#0c0d10] text-gray-100 flex items-center justify-center p-4">
        <form onSubmit={async (e) => { e.preventDefault(); setAuthLoading(true); const { error } = await supabase.auth.signInWithPassword({ email, password }); if (error) setAuthError(error.message); setAuthLoading(false); }} className="w-full max-w-sm bg-[#16181f] border border-gray-800 rounded-2xl p-6 space-y-4">
          <h1 className="text-lg font-bold text-amber-400">Private Screenwriting Studio</h1>
          {authError && <div className="text-xs text-red-400 bg-red-950/50 p-2 rounded">{authError}</div>}
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-[#0c0d10] border border-gray-700 rounded-lg px-3 py-2 text-sm" required />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-[#0c0d10] border border-gray-700 rounded-lg px-3 py-2 text-sm" required />
          <button type="submit" disabled={authLoading} className="w-full bg-amber-500 text-black font-semibold py-2.5 rounded-lg text-sm">{authLoading ? 'Unlocking...' : 'Unlock Studio'}</button>
        </form>
      </div>
    );
  }

  const activeLineObj = lines.find((l) => l.id === activeLineId);

  return (
    <div className="min-h-screen bg-[#121318] text-gray-100 flex flex-col font-sans select-none">
      <style>{`@media print { body { background: white !important; color: black !important; } .no-print { display: none !important; } .script-paper { box-shadow: none !important; max-width: 100% !important; padding: 0.5in !important; margin: 0 !important; } }`}</style>

      <header className="no-print sticky top-0 z-30 bg-[#1c222b] border-b border-gray-800 px-2.5 py-2 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <button onClick={() => { setSidebarTab('file'); setSidebarOpen(true); }} className="p-2 rounded-lg hover:bg-gray-700/60 font-bold text-lg leading-none">☰</button>
          <button onClick={() => { setSidebarTab('file'); setSidebarOpen(true); }} className="truncate text-left">
            <div className="text-xs font-bold text-amber-400 truncate max-w-[130px]">{activeProject?.title}</div>
            <div className="text-[10px] text-gray-400">{stats.pages}p • {stats.words}w • <span className={syncStatus === 'synced' ? 'text-emerald-400' : 'text-amber-400'}>{syncStatus === 'synced' ? 'Saved' : 'Local'}</span></div>
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => { if (history.length) { setRedoStack((r) => [lines, ...r]); updateProject((p) => ({ ...p, lines: history[history.length - 1] })); setHistory((h) => h.slice(0, -1)); } }} disabled={!history.length} className="px-2 py-1.5 rounded bg-gray-800 text-xs disabled:opacity-30">↶</button>
          <button onClick={handleSplitLine} className="px-2 py-1.5 rounded bg-amber-500/20 border border-amber-500/40 text-xs text-amber-300 font-semibold">Split</button>
          <button onClick={() => setViewMode(viewMode === 'script' ? 'cards' : 'script')} className={`px-2 py-1.5 rounded text-xs font-medium ${viewMode === 'cards' ? 'bg-amber-500 text-black font-bold' : 'bg-gray-800'}`}>{viewMode === 'cards' ? 'Script' : 'Cards'}</button>
          <button onClick={() => { setSidebarTab('edit'); setSidebarOpen(true); }} className="px-2 py-1.5 rounded bg-gray-800 text-xs text-amber-300">Edit</button>
        </div>
      </header>

      {viewMode === 'script' && (
        <div className="no-print sticky top-[49px] z-20 bg-[#252c37] border-b border-gray-800 px-2 py-1.5 flex items-center gap-1.5 overflow-x-auto">
          {LINE_TYPES.map((t) => {
            const active = t.id === 'dual' ? activeLineObj?.dual : activeLineObj?.type === t.id;
            return (
              <button key={t.id} onMouseDown={(e) => { e.preventDefault(); handleSelectType(t.id); }} className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap ${active ? 'bg-amber-500 text-black' : 'bg-[#1a1f27] text-gray-200'}`}>{t.label}</button>
            );
          })}
          <button onMouseDown={(e) => { e.preventDefault(); addLineAfter(activeLineId || lines[lines.length - 1]?.id); }} className="px-2.5 py-1.5 rounded-md text-xs font-bold bg-emerald-600 text-white whitespace-nowrap ml-auto">+ Line</button>
        </div>
      )}

      {viewMode === 'script' && (activeLineObj?.type === 'character' || activeLineObj?.type === 'scene') && (
        <div className="no-print bg-[#1a2029] border-b border-gray-800 px-2.5 py-1 flex items-center gap-1.5 overflow-x-auto text-[11px]">
          {activeLineObj.type === 'character'
            ? stats.characters.map((c) => (
                <button key={c} onMouseDown={(e) => { e.preventDefault(); commitLines(lines.map((l) => (l.id === activeLineObj.id ? { ...l, text: c } : l))); focusLine(activeLineObj.id, c.length); }} className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono whitespace-nowrap">{c}</button>
              ))
            : ['INT. ', 'EXT. ', ' - DAY', ' - NIGHT', ' - CONTINUOUS'].map((tag) => (
                <button key={tag} onMouseDown={(e) => { e.preventDefault(); const nextVal = (activeLineObj.text + tag).toUpperCase(); commitLines(lines.map((l) => (l.id === activeLineObj.id ? { ...l, text: nextVal } : l))); focusLine(activeLineObj.id, nextVal.length); }} className="px-2 py-0.5 rounded bg-gray-800 text-gray-200 font-mono whitespace-nowrap">{tag.trim()}</button>
              ))}
        </div>
      )}

      <main className="flex-1 overflow-y-auto p-2 sm:p-6">
        {viewMode === 'cards' ? (
          <div className="max-w-2xl mx-auto space-y-3 pb-20">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-amber-400">SCENE INDEX CARDS ({stats.scenes})</h2>
              <button onClick={() => { addLineAfter(lines[lines.length - 1]?.id, 'scene'); setViewMode('script'); }} className="text-xs bg-amber-500 text-black font-semibold px-3 py-1.5 rounded-lg">+ New Scene</button>
            </div>
            {computedLines.filter((l) => l.type === 'scene').map((sc) => (
              <div key={sc.id} onClick={() => { setViewMode('script'); focusLine(sc.id); }} className="bg-[#1e232d] border border-gray-700 rounded-xl p-3.5 cursor-pointer">
                <div className="text-xs font-mono font-bold text-amber-400">{sc.sceneNumber}. {sc.text || 'UNTITLED SCENE'}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="script-paper relative max-w-[680px] mx-auto bg-white text-black rounded-sm shadow-2xl px-4 sm:px-12 py-8 min-h-[78vh] font-mono text-[14px] leading-[1.35]">
            {activeProject.headerText && <div className="text-[10px] text-gray-400 text-right mb-3">{activeProject.headerText}</div>}
            {activeProject.watermark && <div className="pointer-events-none fixed inset-0 flex items-center justify-center opacity-10 text-4xl font-bold -rotate-45 text-gray-800">{activeProject.watermark}</div>}

            {computedLines.map((line, index) => {
              const isSelected = line.id === activeLineId;
              let wrap = 'relative flex items-start ';
              let inp = 'w-full bg-transparent outline-none resize-none overflow-hidden font-mono text-[14px] leading-[1.35] text-black ';
              if (line.dual) wrap += 'w-1/2 inline-flex align-top pr-2 ';
              if (line.type === 'scene') { wrap += 'mt-5 mb-2 font-bold uppercase'; inp += 'font-bold uppercase'; }
              else if (line.type === 'action') { wrap += 'my-2'; }
              else if (line.type === 'character') { wrap += 'mt-4 mb-0 pl-[28%] sm:pl-[35%] font-semibold uppercase'; inp += 'uppercase'; }
              else if (line.type === 'parenthetical') { wrap += 'my-0 pl-[20%] sm:pl-[27%] pr-[15%] text-gray-800'; }
              else if (line.type === 'dialogue') { wrap += 'mb-2 pl-[12%] sm:pl-[18%] pr-[10%] sm:pr-[16%]'; }
              else if (line.type === 'transition') { wrap += 'my-3 justify-end text-right uppercase font-semibold'; inp += 'text-right uppercase'; }

              return (
                <React.Fragment key={line.id}>
                  {index > 0 && index % 55 === 0 && (
                    <div className="no-print my-6 border-t-2 border-dashed border-gray-300 text-center">
                      <span className="bg-white px-2 text-[10px] text-gray-400 -mt-2.5 inline-block">PAGE {Math.floor(index / 55) + 1}</span>
                    </div>
                  )}
                  <div onClick={() => setActiveLineId(line.id)} className={`${wrap} ${isSelected ? 'bg-amber-100/70 rounded px-1 -mx-1' : ''}`}>
                    {line.type === 'scene' && showSceneNumbers && <span className="text-xs text-gray-500 mr-2 pt-0.5">{line.sceneNumber}</span>}
                    <div className="flex-1 min-w-0">
                      <textarea
                        ref={(el) => (inputRefs.current[line.id] = el)}
                        rows={1}
                        value={line.text}
                        onFocus={() => setActiveLineId(line.id)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw.includes('\n') && raw.split('\n').filter((x) => x.trim()).length > 1) {
                            const splitBlocks = parseRawScriptText(raw);
                            const next = [...lines];
                            next.splice(index, 1, ...splitBlocks);
                            commitLines(next);
                            focusLine(splitBlocks[splitBlocks.length - 1].id);
                            showToast(`Auto-formatted ${splitBlocks.length} lines`);
                            return;
                          }
                          const val = ['scene', 'character', 'transition'].includes(line.type) ? raw.toUpperCase() : raw;
                          updateProject((p) => ({ ...p, lines: p.lines.map((l) => (l.id === line.id ? { ...l, text: val, revised: revMode ? true : l.revised } : l)) }));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addLineAfter(line.id); }
                          else if (e.key === 'Backspace' && line.text === '' && lines.length > 1) {
                            e.preventDefault();
                            const prev = lines[Math.max(0, index - 1)];
                            commitLines(lines.filter((l) => l.id !== line.id));
                            if (prev) focusLine(prev.id, prev.text.length);
                          }
                        }}
                        placeholder={line.type === 'scene' ? 'INT. LOCATION - DAY' : line.type === 'character' ? 'CHARACTER' : line.type === 'parenthetical' ? '(beat)' : line.type === 'dialogue' ? 'Dialogue...' : line.type === 'transition' ? 'CUT TO:' : 'Action...'}
                        className={inp}
                      />
                      {line.type === 'character' && line.displayChar?.endsWith("(CONT'D)") && (
                        <div className="text-[11px] text-gray-500 -mt-1">↳ Auto: {line.displayChar}</div>
                      )}
                    </div>
                    {line.revised && <span className="text-xs font-bold text-amber-600 ml-1">*</span>}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        )}
      </main>

      <StudioDrawer
        open={sidebarOpen} onClose={() => setSidebarOpen(false)} tab={sidebarTab} setTab={setSidebarTab}
        projects={projects} activeProject={activeProject} setActiveProjectId={setActiveProjectId}
        createProject={() => { const np = { id: 'proj-' + Date.now(), title: 'NEW SCREENPLAY', author: '', watermark: '', headerText: '', privatePad: '', lines: [{ id: String(Date.now()), type: 'scene', text: 'INT. LOCATION - DAY' }] }; setProjects((p) => [np, ...p]); setActiveProjectId(np.id); setSidebarOpen(false); showToast('Created new script'); }}
        cloneProject={() => { const cp = { ...activeProject, id: 'proj-' + Date.now(), title: activeProject.title + ' (COPY)' }; setProjects((p) => [cp, ...p]); setActiveProjectId(cp.id); showToast('Cloned script'); }}
        deleteProject={() => { if (projects.length <= 1) return showToast('Cannot delete last project'); const rem = projects.filter((p) => p.id !== activeProject.id); setProjects(rem); setActiveProjectId(rem[0].id); showToast('Deleted project'); }}
        updateProject={updateProject}
        onImportFile={handleImportFile}
        onExportPDF={() => { setSidebarOpen(false); setTimeout(() => window.print(), 250); }}
        onExportFDX={exportFDX} onExportFountain={exportFountain} onExportTXT={exportTXT}
        onExportJSON={() => { downloadText(JSON.stringify(activeProject, null, 2), 'json', 'application/json'); showToast('Saved JSON backup'); }}
        onUndo={() => { if (history.length) { setRedoStack((r) => [lines, ...r]); updateProject((p) => ({ ...p, lines: history[history.length - 1] })); setHistory((h) => h.slice(0, -1)); } }}
        onRedo={() => { if (redoStack.length) { setHistory((h) => [...h, lines]); updateProject((p) => ({ ...p, lines: redoStack[0] })); setRedoStack((r) => r.slice(1)); } }}
        canUndo={history.length > 0} canRedo={redoStack.length > 0}
        onCutLine={() => { const t = lines.find((l) => l.id === activeLineId); if (t && lines.length > 1) { setClipboardLine(t); commitLines(lines.filter((l) => l.id !== t.id)); showToast('Cut line'); } }}
        onCopyLine={() => { const t = lines.find((l) => l.id === activeLineId); if (t) { setClipboardLine(t); showToast('Copied line'); } }}
        onPasteLine={() => { if (!clipboardLine) return; const idx = lines.findIndex((l) => l.id === activeLineId); const copy = { ...clipboardLine, id: String(Date.now()) }; const next = [...lines]; next.splice(idx + 1, 0, copy); commitLines(next); focusLine(copy.id); showToast('Pasted line'); }}
        hasClipboard={!!clipboardLine}
        onDuplicateLine={() => { const idx = lines.findIndex((l) => l.id === activeLineId); if (idx < 0) return; const dup = { ...lines[idx], id: String(Date.now()) }; const next = [...lines]; next.splice(idx + 1, 0, dup); commitLines(next); focusLine(dup.id); showToast('Duplicated line'); }}
        onSplitLine={handleSplitLine}
        onDeleteLine={() => { if (lines.length > 1) { commitLines(lines.filter((l) => l.id !== activeLineId)); showToast('Deleted line'); } }}
        onMoveLine={(dir) => { const idx = lines.findIndex((l) => l.id === activeLineId); const to = idx + dir; if (idx < 0 || to < 0 || to >= lines.length) return; const c = [...lines]; const [m] = c.splice(idx, 1); c.splice(to, 0, m); commitLines(c); }}
        onFindReplace={(f, r) => { if (!f) return; const rx = new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); commitLines(lines.map((l) => ({ ...l, text: l.text.replace(rx, r) }))); showToast('Replaced all'); }}
        onRenameCharacter={(oldC, newC) => { if (!oldC || !newC) return; commitLines(lines.map((l) => (l.type === 'character' && cleanCharName(l.text) === oldC ? { ...l, text: newC } : l))); showToast(`Renamed ${oldC} -> ${newC}`); }}
        onClearScript={() => { commitLines([{ id: String(Date.now()), type: 'scene', text: 'INT. LOCATION - DAY' }]); showToast('Cleared script'); }}
        revMode={revMode} setRevMode={setRevMode} showSceneNumbers={showSceneNumbers} setShowSceneNumbers={setShowSceneNumbers}
        typewriterMode={typewriterMode} setTypewriterMode={setTypewriterMode} goalEnabled={goalEnabled} setGoalEnabled={setGoalEnabled}
        dailyGoal={dailyGoal} setDailyGoal={setDailyGoal} stats={stats} setViewMode={setViewMode}
      />

      {toast && <div className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 bg-amber-500 text-black font-semibold text-xs px-4 py-2 rounded-full shadow-lg z-50">{toast}</div>}
    </div>
  );
}

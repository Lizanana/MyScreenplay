import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

const LINE_TYPES = [
  { id: 'scene', label: 'Scene' },
  { id: 'action', label: 'Action' },
  { id: 'character', label: 'Character' },
  { id: 'parenthetical', label: 'Parens' },
  { id: 'dialogue', label: 'Dialogue' },
  { id: 'transition', label: 'Transition' },
];

const DEFAULT_LINES = [
  { id: '1', type: 'scene', text: 'INT. COFFEE SHOP - DAY' },
  { id: '2', type: 'action', text: 'Rain streaks down the window.' },
  { id: '3', type: 'character', text: 'MAYA' },
  { id: '4', type: 'parenthetical', text: '(softly)' },
  { id: '5', type: 'dialogue', text: 'One line at a time.' },
  { id: '6', type: 'action', text: 'She takes a slow sip of her coffee.' },
  { id: '7', type: 'character', text: 'MAYA' },
  { id: '8', type: 'dialogue', text: 'That is how every great script starts.' },
];

const cleanCharName = (name) =>
  (name || '')
    .replace(/\s*\(CONT['’]?D\)\s*$/i, '')
    .replace(/\s*\(V\.O\.\)\s*$/i, '')
    .replace(/\s*\(O\.S\.\)\s*$/i, '')
    .trim()
    .toUpperCase();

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
    return [
      {
        id: 'default-proj',
        title: 'UNTITLED SCREENPLAY',
        author: '',
        contact: '',
        privatePad: '',
        lines: DEFAULT_LINES,
        updatedAt: new Date().toISOString(),
      },
    ];
  });

  const [activeProjectId, setActiveProjectId] = useState(() => projects[0]?.id || 'default-proj');
  const [activeLineId, setActiveLineId] = useState('1');
  const [history, setHistory] = useState([]);
  const [redoStack, setRedoStack] = useState([]);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState('menu');
  const [viewMode, setViewMode] = useState('script');
  const [syncStatus, setSyncStatus] = useState('offline');
  const [revMode, setRevMode] = useState(false);
  const [showSceneNumbers, setShowSceneNumbers] = useState(true);
  const [typewriterMode, setTypewriterMode] = useState(false);
  const [dailyGoal, setDailyGoal] = useState(500);
  const [goalEnabled, setGoalEnabled] = useState(false);

  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [oldCharName, setOldCharName] = useState('');
  const [newCharName, setNewCharName] = useState('');
  const [toast, setToast] = useState('');

  const inputRefs = useRef({});
  const saveTimerRef = useRef(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const lines = activeProject?.lines || DEFAULT_LINES;

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, sess) => setSession(sess));
    return () => listener?.subscription?.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session?.user) return;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('screenplays')
          .select('*')
          .eq('user_id', session.user.id)
          .order('updated_at', { ascending: false });
        if (!error && data && data.length > 0) {
          const mapped = data.map((row) => ({
            id: row.id,
            title: row.title || 'UNTITLED SCREENPLAY',
            author: row.author || '',
            contact: row.contact || '',
            privatePad: row.private_pad || '',
            lines: Array.isArray(row.content) && row.content.length ? row.content : DEFAULT_LINES,
            updatedAt: row.updated_at,
          }));
          setProjects(mapped);
          setActiveProjectId(mapped[0].id);
          setSyncStatus('synced');
        }
      } catch (e) {
        setSyncStatus('offline');
      }
    })();
  }, [session]);

  useEffect(() => {
    try {
      localStorage.setItem('screenplay_studio_projects_v2', JSON.stringify(projects));
    } catch (e) {}

    if (!supabase || !session?.user || !activeProject) return;
    setSyncStatus('saving');
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try {
        const { error } = await supabase.from('screenplays').upsert({
          id: activeProject.id,
          user_id: session.user.id,
          title: activeProject.title,
          content: activeProject.lines,
          updated_at: new Date().toISOString(),
        });
        setSyncStatus(error ? 'offline' : 'synced');
      } catch (e) {
        setSyncStatus('offline');
      }
    }, 1200);
  }, [projects, session]);

  const computedLines = useMemo(() => {
    let lastSpeaker = null;
    let sceneCount = 0;
    return lines.map((line) => {
      if (line.type === 'scene') {
        lastSpeaker = null;
        sceneCount += 1;
        return { ...line, sceneNumber: sceneCount };
      }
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
    const words = lines.reduce(
      (acc, l) => acc + (l.text.trim() ? l.text.trim().split(/\s+/).length : 0),
      0
    );
    const totalVisualLines = lines.reduce((acc, l) => {
      const len = l.text.length || 1;
      const width = l.type === 'dialogue' ? 35 : l.type === 'parenthetical' ? 25 : 60;
      return acc + Math.ceil(len / width) + (l.type === 'scene' || l.type === 'character' ? 1 : 0);
    }, 0);
    const pages = Math.max(1, Math.ceil(totalVisualLines / 55));
    const scenes = lines.filter((l) => l.type === 'scene').length;
    const characters = Array.from(
      new Set(lines.filter((l) => l.type === 'character').map((l) => cleanCharName(l.text)).filter(Boolean))
    );
    return { words, pages, scenes, characters };
  }, [lines]);

  const updateProject = (updater) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? { ...updater(p), updatedAt: new Date().toISOString() } : p))
    );
  };

  const commitLines = (newLines) => {
    setHistory((h) => [...h.slice(-29), lines]);
    setRedoStack([]);
    updateProject((p) => ({ ...p, lines: newLines }));
  };

  const handleUndo = () => {
    if (!history.length) return;
    const previous = history[history.length - 1];
    setRedoStack((r) => [lines, ...r]);
    setHistory((h) => h.slice(0, -1));
    updateProject((p) => ({ ...p, lines: previous }));
    showToast('Undid last change');
  };

  const handleRedo = () => {
    if (!redoStack.length) return;
    const next = redoStack[0];
    setHistory((h) => [...h, lines]);
    setRedoStack((r) => r.slice(1));
    updateProject((p) => ({ ...p, lines: next }));
    showToast('Redid change');
  };

  const focusLine = (id, cursorPos = null) => {
    setActiveLineId(id);
    setTimeout(() => {
      const el = inputRefs.current[id];
      if (el) {
        el.focus();
        if (cursorPos !== null && el.setSelectionRange) {
          el.setSelectionRange(cursorPos, cursorPos);
        }
        if (typewriterMode) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }, 20);
  };

  const handleSelectType = (typeId) => {
    const targetId = activeLineId || lines[lines.length - 1]?.id;
    if (!targetId) return;

    const updated = lines.map((l) => {
      if (l.id !== targetId) return l;
      let nextText = l.text;
      if (typeId === 'parenthetical') {
        const stripped = nextText.replace(/^\(|\)$/g, '').trim();
        nextText = `(${stripped})`;
      } else if (typeId === 'scene' || typeId === 'character' || typeId === 'transition') {
        nextText = nextText.toUpperCase();
      }
      return { ...l, type: typeId, text: nextText, revised: revMode ? true : l.revised };
    });

    commitLines(updated);
    if (typeId === 'parenthetical') {
      const lineObj = updated.find((l) => l.id === targetId);
      const pos = lineObj && lineObj.text.length > 2 ? lineObj.text.length - 1 : 1;
      focusLine(targetId, pos);
    } else {
      focusLine(targetId);
    }
  };

  const handleLineChange = (id, value, type) => {
    let formatted = value;
    if (type === 'scene' || type === 'character' || type === 'transition') {
      formatted = value.toUpperCase();
    }
    const updated = lines.map((l) =>
      l.id === id ? { ...l, text: formatted, revised: revMode ? true : l.revised } : l
    );
    updateProject((p) => ({ ...p, lines: updated }));
  };

  const addLineAfter = (afterId, customType = null) => {
    const idx = lines.findIndex((l) => l.id === afterId);
    const current = lines[idx];
    const nextTypeMap = {
      scene: 'action',
      action: 'action',
      character: 'dialogue',
      parenthetical: 'dialogue',
      dialogue: 'action',
      transition: 'scene',
    };
    const newType = customType || (current ? nextTypeMap[current.type] || 'action' : 'action');
    const newId = String(Date.now() + Math.random());
    const newLine = {
      id: newId,
      type: newType,
      text: newType === 'parenthetical' ? '()' : '',
      revised: revMode,
    };
    const nextLines = [...lines];
    nextLines.splice(idx + 1, 0, newLine);
    commitLines(nextLines);
    focusLine(newId, newType === 'parenthetical' ? 1 : 0);
  };

  const handleKeyDown = (e, line) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      addLineAfter(line.id);
    } else if (e.key === 'Backspace' && line.text === '' && lines.length > 1) {
      e.preventDefault();
      const idx = lines.findIndex((l) => l.id === line.id);
      const prevLine = lines[Math.max(0, idx - 1)];
      commitLines(lines.filter((l) => l.id !== line.id));
      if (prevLine) focusLine(prevLine.id, prevLine.text.length);
    }
  };

  const moveLine = (direction) => {
    const idx = lines.findIndex((l) => l.id === activeLineId);
    if (idx < 0) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= lines.length) return;
    const copy = [...lines];
    const [removed] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, removed);
    commitLines(copy);
    focusLine(removed.id);
  };

  const handleFindReplace = () => {
    if (!findText) return;
    const regex = new RegExp(findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let count = 0;
    const updated = lines.map((l) => {
      if (regex.test(l.text)) {
        count += 1;
        return { ...l, text: l.text.replace(regex, replaceText), revised: revMode ? true : l.revised };
      }
      return l;
    });
    commitLines(updated);
    showToast(`Replaced in ${count} line(s)`);
  };

  const handleRenameCharacter = () => {
    const target = cleanCharName(oldCharName);
    const replacement = cleanCharName(newCharName);
    if (!target || !replacement) return;
    let count = 0;
    const updated = lines.map((l) => {
      if (l.type === 'character' && cleanCharName(l.text) === target) {
        count += 1;
        return { ...l, text: replacement };
      }
      return l;
    });
    commitLines(updated);
    setOldCharName('');
    setNewCharName('');
    showToast(`Renamed ${target} -> ${replacement} (${count}x)`);
  };

  const exportFDX = () => {
    const typeMap = {
      scene: 'Scene Heading',
      action: 'Action',
      character: 'Character',
      parenthetical: 'Parenthetical',
      dialogue: 'Dialogue',
      transition: 'Transition',
    };
    const paragraphs = computedLines
      .map((l) => {
        const val = l.type === 'character' && l.displayChar ? l.displayChar : l.text;
        const escaped = val.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return `    <Paragraph Type="${typeMap[l.type] || 'Action'}"><Text>${escaped}</Text></Paragraph>`;
      })
      .join('\n');
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<FinalDraft DocumentType="Script" Template="No" Version="1">\n  <Content>\n${paragraphs}\n  </Content>\n</FinalDraft>`;
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeProject.title || 'screenplay').toLowerCase().replace(/\s+/g, '_')}.fdx`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported .FDX file');
  };

  const importFDX = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(ev.target.result, 'text/xml');
        const paras = Array.from(doc.getElementsByTagName('Paragraph'));
        const revMap = {
          'Scene Heading': 'scene',
          Action: 'action',
          Character: 'character',
          Parenthetical: 'parenthetical',
          Dialogue: 'dialogue',
          Transition: 'transition',
        };
        const imported = paras
          .map((p, i) => ({
            id: String(Date.now() + i),
            type: revMap[p.getAttribute('Type')] || 'action',
            text: p.textContent || '',
          }))
          .filter((l) => l.text.trim().length > 0);
        if (imported.length) {
          commitLines(imported);
          showToast(`Imported ${imported.length} lines`);
          setSidebarOpen(false);
        }
      } catch (err) {
        showToast('Could not parse .FDX file');
      }
    };
    reader.readAsText(file);
  };

  const exportPDF = () => {
    setSidebarOpen(false);
    setTimeout(() => window.print(), 250);
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!supabase) return;
    setAuthLoading(true);
    setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setAuthError(error.message);
    setAuthLoading(false);
  };

  useEffect(() => {
    Object.values(inputRefs.current).forEach((el) => {
      if (el) {
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
      }
    });
  }, [lines, viewMode]);

  if (supabase && !session) {
    return (
      <div className="min-h-screen bg-[#0c0d10] text-gray-100 flex items-center justify-center p-4">
        <form onSubmit={handleLogin} className="w-full max-w-sm bg-[#16181f] border border-gray-800 rounded-2xl p-6 space-y-4">
          <h1 className="text-lg font-bold text-amber-400">Private Screenwriting Studio</h1>
          <p className="text-xs text-gray-400">Sign in to sync your scripts across devices.</p>
          {authError && <div className="text-xs text-red-400 bg-red-950/50 border border-red-800 p-2 rounded">{authError}</div>}
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-[#0c0d10] border border-gray-700 rounded-lg px-3 py-2 text-sm" required />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-[#0c0d10] border border-gray-700 rounded-lg px-3 py-2 text-sm" required />
          <button type="submit" disabled={authLoading} className="w-full bg-amber-500 hover:bg-amber-400 text-black font-semibold py-2.5 rounded-lg text-sm">
            {authLoading ? 'Unlocking...' : 'Unlock Studio'}
          </button>
        </form>
      </div>
    );
  }

  const activeLineObj = lines.find((l) => l.id === activeLineId);

  return (
    <div className="min-h-screen bg-[#121318] text-gray-100 flex flex-col font-sans select-none">
      <style>{`
        @media print {
          body { background: white !important; color: black !important; }
          .no-print { display: none !important; }
          .script-paper { box-shadow: none !important; max-width: 100% !important; padding: 0.5in !important; margin: 0 !important; }
          textarea { border: none !important; resize: none !important; color: black !important; }
        }
      `}</style>

      <header className="no-print sticky top-0 z-30 bg-[#1c222b] border-b border-gray-800 px-2.5 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button onClick={() => { setSidebarTab('menu'); setSidebarOpen(true); }} className="p-2 rounded-lg hover:bg-gray-700/60 text-gray-200 font-bold text-lg leading-none">☰</button>
          <button onClick={() => { setSidebarTab('project'); setSidebarOpen(true); }} className="truncate text-left">
            <div className="text-xs font-bold text-amber-400 truncate max-w-[145px]">{activeProject?.title || 'UNTITLED SCREENPLAY'}</div>
            <div className="text-[10px] text-gray-400 flex items-center gap-1.5">
              <span>{stats.pages}p • {stats.words}w</span>
              <span className={syncStatus === 'synced' ? 'text-emerald-400' : 'text-amber-400'}>
                {syncStatus === 'synced' ? '● Saved' : syncStatus === 'saving' ? '● Saving...' : '● Local'}
              </span>
            </div>
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={handleUndo} disabled={!history.length} className="px-2 py-1.5 rounded bg-gray-800 text-xs disabled:opacity-30">↶</button>
          <button onClick={handleRedo} disabled={!redoStack.length} className="px-2 py-1.5 rounded bg-gray-800 text-xs disabled:opacity-30">↷</button>
          <button onClick={() => setViewMode(viewMode === 'script' ? 'cards' : 'script')} className={`px-2.5 py-1.5 rounded text-xs font-medium ${viewMode === 'cards' ? 'bg-amber-500 text-black font-bold' : 'bg-gray-800 text-gray-200'}`}>
            {viewMode === 'cards' ? 'Script' : 'Cards'}
          </button>
          <button onClick={() => { setSidebarTab('tools'); setSidebarOpen(true); }} className="px-2.5 py-1.5 rounded bg-gray-800 text-xs text-amber-300 font-medium">Tools</button>
        </div>
      </header>

      {viewMode === 'script' && (
        <div className="no-print sticky top-[49px] z-20 bg-[#252c37] border-b border-gray-800 px-2 py-1.5 flex items-center gap-1.5 overflow-x-auto">
          {LINE_TYPES.map((t) => (
            <button
              key={t.id}
              onMouseDown={(e) => { e.preventDefault(); handleSelectType(t.id); }}
              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition ${activeLineObj?.type === t.id ? 'bg-amber-500 text-black shadow' : 'bg-[#1a1f27] text-gray-200 hover:bg-gray-700'}`}
            >
              {t.label}
            </button>
          ))}
          <button onMouseDown={(e) => { e.preventDefault(); addLineAfter(activeLineId || lines[lines.length - 1]?.id); }} className="px-2.5 py-1.5 rounded-md text-xs font-bold bg-emerald-600 text-white whitespace-nowrap ml-auto">+ Line</button>
        </div>
      )}

      {goalEnabled && (
        <div className="no-print bg-[#181d24] px-3 py-1 border-b border-gray-800 flex items-center justify-between text-[11px]">
          <span className="text-gray-400">Daily Goal: {stats.words} / {dailyGoal} words</span>
          <div className="w-28 h-1.5 bg-gray-700 rounded-full overflow-hidden">
            <div className="h-full bg-emerald-400" style={{ width: `${Math.min(100, Math.round((stats.words / dailyGoal) * 100))}%` }} />
          </div>
        </div>
      )}

      <main className="flex-1 overflow-y-auto p-2 sm:p-6">
        {viewMode === 'cards' ? (
          <div className="max-w-2xl mx-auto space-y-3 pb-20">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-amber-400">SCENE INDEX CARDS ({stats.scenes})</h2>
              <button onClick={() => { addLineAfter(lines[lines.length - 1]?.id, 'scene'); setViewMode('script'); }} className="text-xs bg-amber-500 text-black font-semibold px-3 py-1.5 rounded-lg">+ New Scene</button>
            </div>
            {computedLines.filter((l) => l.type === 'scene').map((sceneLine) => {
              const startIdx = lines.findIndex((l) => l.id === sceneLine.id);
              const nextSceneIdx = lines.findIndex((l, idx) => idx > startIdx && l.type === 'scene');
              const slice = lines.slice(startIdx + 1, nextSceneIdx === -1 ? lines.length : nextSceneIdx);
              const preview = slice.map((s) => s.text).join(' ').slice(0, 140);
              return (
                <div key={sceneLine.id} onClick={() => { setViewMode('script'); focusLine(sceneLine.id); }} className="bg-[#1e232d] border border-gray-700 rounded-xl p-3.5 cursor-pointer hover:border-amber-400 transition">
                  <div className="text-xs font-mono font-bold text-amber-400 mb-1">{sceneLine.sceneNumber}. {sceneLine.text || 'UNTITLED SCENE'}</div>
                  <p className="text-xs font-mono text-gray-300 line-clamp-2">{preview || 'Tap to write scene action & dialogue...'}</p>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="script-paper max-w-[680px] mx-auto bg-white text-black rounded-sm shadow-2xl px-4 sm:px-12 py-8 min-h-[78vh] font-mono text-[14px] leading-[1.35]">
            {computedLines.map((line, index) => {
              const isSelected = line.id === activeLineId;
              let wrapperClass = 'relative group flex items-start ';
              let inputClass = 'w-full bg-transparent outline-none resize-none overflow-hidden font-mono text-[14px] leading-[1.35] text-black ';
              if (line.type === 'scene') { wrapperClass += 'mt-5 mb-2 font-bold uppercase'; inputClass += 'font-bold uppercase'; }
              else if (line.type === 'action') { wrapperClass += 'my-2'; }
              else if (line.type === 'character') { wrapperClass += 'mt-4 mb-0 pl-[28%] sm:pl-[35%] font-semibold uppercase'; inputClass += 'uppercase'; }
              else if (line.type === 'parenthetical') { wrapperClass += 'my-0 pl-[20%] sm:pl-[27%] pr-[15%] text-gray-800'; }
              else if (line.type === 'dialogue') { wrapperClass += 'mb-2 pl-[12%] sm:pl-[18%] pr-[10%] sm:pr-[16%]'; }
              else if (line.type === 'transition') { wrapperClass += 'my-3 justify-end text-right uppercase font-semibold'; inputClass += 'text-right uppercase'; }

              const showPageDivider = index > 0 && index % 55 === 0;
              return (
                <React.Fragment key={line.id}>
                  {showPageDivider && (
                    <div className="no-print my-6 border-t-2 border-dashed border-gray-300 text-center">
                      <span className="bg-white px-2 text-[10px] text-gray-400 -mt-2.5 inline-block">PAGE {Math.floor(index / 55) + 1}</span>
                    </div>
                  )}
                  <div onClick={() => setActiveLineId(line.id)} className={`${wrapperClass} ${isSelected ? 'bg-amber-100/70 rounded px-1 -mx-1' : ''}`}>
                    {line.type === 'scene' && showSceneNumbers && <span className="text-xs text-gray-500 mr-2 select-none pt-0.5">{line.sceneNumber}</span>}
                    <div className="flex-1 min-w-0">
                      <textarea
                        ref={(el) => (inputRefs.current[line.id] = el)}
                        rows={1}
                        value={line.text}
                        onFocus={() => setActiveLineId(line.id)}
                        onChange={(e) => handleLineChange(line.id, e.target.value, line.type)}
                        onKeyDown={(e) => handleKeyDown(e, line)}
                        placeholder={line.type === 'scene' ? 'INT. LOCATION - DAY' : line.type === 'character' ? 'CHARACTER NAME' : line.type === 'parenthetical' ? '(beat)' : line.type === 'dialogue' ? 'Dialogue...' : line.type === 'transition' ? 'CUT TO:' : 'Action description...'}
                        className={inputClass}
                      />
                      {line.type === 'character' && line.displayChar && line.displayChar.endsWith("(CONT'D)") && (
                        <div className="text-[11px] text-gray-500 -mt-1 select-none">↳ Auto: {line.displayChar}</div>
                      )}
                    </div>
                    {line.revised && <span className="text-xs font-bold text-amber-600 ml-1 select-none">*</span>}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        )}
      </main>

      {sidebarOpen && (
        <div className="no-print fixed inset-0 z-50 flex">
          <div className="w-72 max-w-[82vw] bg-[#26323d] text-gray-100 h-full flex flex-col shadow-2xl border-r border-gray-700">
            <div className="p-3.5 bg-[#1d2730] flex items-center justify-between border-b border-gray-700">
              <span className="font-bold text-sm text-amber-400">Studio Menu</span>
              <button onClick={() => setSidebarOpen(false)} className="text-gray-300 text-lg px-2">✕</button>
            </div>
            <div className="grid grid-cols-4 bg-[#1f2933] border-b border-gray-700 text-[11px]">
              {[{ id: 'menu', label: 'Menu' }, { id: 'project', label: 'Project' }, { id: 'tools', label: 'Tools' }, { id: 'stats', label: 'Stats' }].map((tab) => (
                <button key={tab.id} onClick={() => setSidebarTab(tab.id)} className={`py-2.5 font-semibold ${sidebarTab === tab.id ? 'text-amber-400 border-b-2 border-amber-400 bg-[#26323d]' : 'text-gray-400'}`}>{tab.label}</button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-3.5 space-y-2 text-sm">
              {sidebarTab === 'menu' && (
                <>
                  <button onClick={() => setSidebarTab('project')} className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-white/10 flex justify-between"><span>📁 File & Projects</span><span>›</span></button>
                  <button onClick={() => setSidebarTab('titlepage')} className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-white/10 flex justify-between"><span>📄 Title Page</span><span>›</span></button>
                  <button onClick={() => setSidebarTab('pad')} className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-white/10 flex justify-between"><span>🕵️ Private Pad (Notes)</span><span>›</span></button>
                  <button onClick={() => { setViewMode('cards'); setSidebarOpen(false); }} className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-white/10 flex justify-between"><span>🗂️ Index Cards View</span><span>›</span></button>
                  <button onClick={() => setSidebarTab('find')} className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-white/10 flex justify-between"><span>🔍 Find & Replace</span><span>›</span></button>
                  <button onClick={() => setSidebarTab('tools')} className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-white/10 flex justify-between"><span>🛠️ Rename Character & Tools</span><span>›</span></button>
                  <button onClick={exportPDF} className="w-full text-left px-3 py-2.5 rounded-lg bg-amber-500/20 text-amber-300 font-semibold">🖨️ Quick Export (PDF)</button>
                  <button onClick={exportFDX} className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-white/10">💾 Export .FDX (Final Draft)</button>
                  <label className="block w-full text-left px-3 py-2.5 rounded-lg hover:bg-white/10 cursor-pointer">📂 Import .FDX<input type="file" accept=".fdx,.xml" onChange={importFDX} className="hidden" /></label>
                </>
              )}
              {sidebarTab === 'project' && (
                <div className="space-y-3">
                  <label className="block text-xs text-gray-400">Script Title</label>
                  <input type="text" value={activeProject.title} onChange={(e) => updateProject((p) => ({ ...p, title: e.target.value.toUpperCase() }))} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-2 text-xs font-bold" />
                  <button onClick={() => { const newProj = { id: 'proj-' + Date.now(), title: 'NEW SCREENPLAY', author: '', contact: '', privatePad: '', lines: [{ id: String(Date.now()), type: 'scene', text: 'INT. LOCATION - DAY' }], updatedAt: new Date().toISOString() }; setProjects((prev) => [newProj, ...prev]); setActiveProjectId(newProj.id); setSidebarOpen(false); showToast('Created new project'); }} className="w-full bg-amber-500 text-black font-semibold py-2 rounded-lg text-xs">+ New Project</button>
                  <div className="pt-2 border-t border-gray-700">
                    <div className="text-xs text-gray-400 mb-2">Your Projects ({projects.length})</div>
                    {projects.map((p) => (
                      <button key={p.id} onClick={() => { setActiveProjectId(p.id); setSidebarOpen(false); }} className={`w-full text-left px-2.5 py-2 rounded mb-1 text-xs ${p.id === activeProject.id ? 'bg-amber-500/20 text-amber-300 font-bold' : 'hover:bg-white/5'}`}>{p.title}</button>
                    ))}
                  </div>
                </div>
              )}
              {sidebarTab === 'titlepage' && (
                <div className="space-y-3">
                  <div className="text-xs font-bold text-amber-400">TITLE PAGE DETAILS</div>
                  <input type="text" placeholder="Screenplay Title" value={activeProject.title} onChange={(e) => updateProject((p) => ({ ...p, title: e.target.value.toUpperCase() }))} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-2 text-xs" />
                  <input type="text" placeholder="Written by" value={activeProject.author || ''} onChange={(e) => updateProject((p) => ({ ...p, author: e.target.value }))} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-2 text-xs" />
                  <textarea rows={3} placeholder="Contact / Draft Date" value={activeProject.contact || ''} onChange={(e) => updateProject((p) => ({ ...p, contact: e.target.value }))} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-2 text-xs" />
                </div>
              )}
              {sidebarTab === 'pad' && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-amber-400">PRIVATE SCRATCHPAD</div>
                  <textarea rows={12} value={activeProject.privatePad || ''} onChange={(e) => updateProject((p) => ({ ...p, privatePad: e.target.value }))} placeholder="Write private story notes here..." className="w-full bg-[#1a222a] border border-gray-600 rounded p-2.5 text-xs leading-relaxed" />
                </div>
              )}
              {sidebarTab === 'find' && (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-amber-400">FIND & REPLACE</div>
                  <input type="text" placeholder="Find text..." value={findText} onChange={(e) => setFindText(e.target.value)} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-2 text-xs" />
                  <input type="text" placeholder="Replace with..." value={replaceText} onChange={(e) => setReplaceText(e.target.value)} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-2 text-xs" />
                  <button onClick={handleFindReplace} className="w-full bg-amber-500 text-black font-semibold py-2 rounded text-xs">Replace All</button>
                </div>
              )}
              {sidebarTab === 'tools' && (
                <div className="space-y-3">
                  <div className="text-xs font-bold text-amber-400">LINE ACTIONS</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => moveLine(-1)} className="bg-[#1a222a] border border-gray-600 py-2 rounded text-xs">↑ Move Line Up</button>
                    <button onClick={() => moveLine(1)} className="bg-[#1a222a] border border-gray-600 py-2 rounded text-xs">↓ Move Line Down</button>
                  </div>
                  <div className="pt-2 border-t border-gray-700 space-y-2">
                    <div className="text-xs font-bold text-amber-400">RENAME CHARACTER</div>
                    <input type="text" placeholder="Current name" value={oldCharName} onChange={(e) => setOldCharName(e.target.value)} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-1.5 text-xs uppercase" />
                    <input type="text" placeholder="New name" value={newCharName} onChange={(e) => setNewCharName(e.target.value)} className="w-full bg-[#1a222a] border border-gray-600 rounded px-2.5 py-1.5 text-xs uppercase" />
                    <button onClick={handleRenameCharacter} className="w-full bg-emerald-600 text-white font-semibold py-1.5 rounded text-xs">Rename Everywhere</button>
                  </div>
                  <div className="pt-2 border-t border-gray-700 space-y-2 text-xs">
                    <label className="flex items-center justify-between py-1"><span>Revision Marks (*)</span><input type="checkbox" checked={revMode} onChange={(e) => setRevMode(e.target.checked)} /></label>
                    <label className="flex items-center justify-between py-1"><span>Scene Numbers</span><input type="checkbox" checked={showSceneNumbers} onChange={(e) => setShowSceneNumbers(e.target.checked)} /></label>
                    <label className="flex items-center justify-between py-1"><span>Typewriter Centering</span><input type="checkbox" checked={typewriterMode} onChange={(e) => setTypewriterMode(e.target.checked)} /></label>
                    <label className="flex items-center justify-between py-1"><span>Daily Word Goal</span><input type="checkbox" checked={goalEnabled} onChange={(e) => setGoalEnabled(e.target.checked)} /></label>
                  </div>
                </div>
              )}
              {sidebarTab === 'stats' && (
                <div className="space-y-3 text-xs">
                  <div className="text-xs font-bold text-amber-400">SCRIPT REPORT</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-[#1a222a] p-2.5 rounded"><div className="text-gray-400">Pages (est.)</div><div className="text-lg font-bold text-white">{stats.pages}</div></div>
                    <div className="bg-[#1a222a] p-2.5 rounded"><div className="text-gray-400">Words</div><div className="text-lg font-bold text-white">{stats.words}</div></div>
                    <div className="bg-[#1a222a] p-2.5 rounded"><div className="text-gray-400">Scenes</div><div className="text-lg font-bold text-white">{stats.scenes}</div></div>
                    <div className="bg-[#1a222a] p-2.5 rounded"><div className="text-gray-400">Characters</div><div className="text-lg font-bold text-white">{stats.characters.length}</div></div>
                  </div>
                  {stats.characters.length > 0 && (
                    <div>
                      <div className="text-gray-400 mb-1">Cast List:</div>
                      <div className="flex flex-wrap gap-1">{stats.characters.map((c) => (<span key={c} className="bg-[#1a222a] px-2 py-0.5 rounded text-[11px]">{c}</span>))}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {toast && (
        <div className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 bg-amber-500 text-black font-semibold text-xs px-4 py-2 rounded-full shadow-lg z-50">{toast}</div>
      )}
    </div>
  );
}

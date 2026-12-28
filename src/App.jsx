import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Save, Cloud, CloudOff, Download, Upload, Trash2, Plus,
  LayoutGrid, FileText, Lock, LogOut, FolderOpen, FilePlus
} from 'lucide-react';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || '',
  import.meta.env.VITE_SUPABASE_ANON_KEY || ''
);

const ELEMENT_STYLES = {
  'scene-heading': 'font-bold uppercase mt-6 mb-2 text-left',
  'action': 'my-3 text-left',
  'character': 'uppercase mt-4 mb-0 ml-[35%] text-left',
  'parenthetical': 'my-0 ml-[28%] mr-[25%] text-left',
  'dialogue': 'mt-0 mb-3 ml-[18%] mr-[18%] text-left',
  'transition': 'uppercase my-4 text-right',
};

const NEXT_ELEMENT = {
  'scene-heading': 'action',
  'action': 'action',
  'character': 'dialogue',
  'parenthetical': 'dialogue',
  'dialogue': 'action',
  'transition': 'scene-heading',
};

const ELEMENT_CYCLE = ['action', 'character', 'parenthetical', 'dialogue', 'transition', 'scene-heading'];

const DEFAULT_BLOCKS = [
  { id: '1', type: 'scene-heading', text: 'INT. COFFEE SHOP - DAY', revised: false },
  { id: '2', type: 'action', text: 'Rain streaks down the window. MAYA (30s) stares at a blank screen.', revised: false },
  { id: '3', type: 'character', text: 'MAYA', revised: false },
  { id: '4', type: 'dialogue', text: 'One line at a time.', revised: false }
];

export default function ScreenplayApp() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');

  const [scriptsList, setScriptsList] = useState([]);
  const [scriptId, setScriptId] = useState(null);
  const [title, setTitle] = useState('UNTITLED SCREENPLAY');
  const [blocks, setBlocks] = useState(DEFAULT_BLOCKS);
  const [activeBlockId, setActiveBlockId] = useState('1');
  const [syncStatus, setSyncStatus] = useState('saved');
  const [revisionMode, setRevisionMode] = useState(false);
  const [viewMode, setViewMode] = useState('script');
  const [showScriptsMenu, setShowScriptsMenu] = useState(false);
  const saveTimeout = useRef(null);

  const smartTypeCharacters = [...new Set(
    blocks.filter(b => b.type === 'character' && b.text.trim()).map(b => b.text.trim().toUpperCase())
  )];
  const smartTypeLocations = [...new Set(
    blocks.filter(b => b.type === 'scene-heading' && b.text.trim()).map(b => b.text.trim().toUpperCase())
  )];

  useEffect(() => {
    if (!import.meta.env.VITE_SUPABASE_URL) {
      setAuthLoading(false);
      setSyncStatus('offline');
      return;
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;

    async function loadScripts() {
      const { data, error } = await supabase
        .from('scripts')
        .select('*')
        .order('updated_at', { ascending: false });

      if (error) {
        setSyncStatus('offline');
        return;
      }

      if (data && data.length > 0) {
        setScriptsList(data);
        selectScript(data[0]);
      } else {
        await createNewScript('UNTITLED SCREENPLAY', DEFAULT_BLOCKS);
      }
    }
    loadScripts();
  }, [session]);

  const selectScript = (script) => {
    setScriptId(script.id);
    setTitle(script.title || 'UNTITLED SCREENPLAY');
    setBlocks(script.content && script.content.length > 0 ? script.content : DEFAULT_BLOCKS);
    setSyncStatus('saved');
    setShowScriptsMenu(false);
  };

  const createNewScript = async (newTitle = 'UNTITLED SCREENPLAY', initialBlocks = DEFAULT_BLOCKS) => {
    if (!session) return;
    setSyncStatus('saving');
    const { data, error } = await supabase
      .from('scripts')
      .insert([{ user_id: session.user.id, title: newTitle, content: initialBlocks }])
      .select()
      .single();

    if (!error && data) {
      setScriptsList(prev => [data, ...prev]);
      selectScript(data);
    } else {
      setSyncStatus('offline');
    }
  };

  useEffect(() => {
    if (!scriptId || !session) return;

    const channel = supabase
      .channel('script-' + scriptId)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'scripts',
        filter: 'id=eq.' + scriptId
      }, (payload) => {
        setBlocks(payload.new.content);
        setTitle(payload.new.title);
        setSyncStatus('saved');
      })
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [scriptId, session]);

  const triggerCloudSync = (updatedBlocks, updatedTitle) => {
    setSyncStatus('saving');
    localStorage.setItem('backup_script_' + (scriptId || 'local'), JSON.stringify({ title: updatedTitle, blocks: updatedBlocks }));

    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    saveTimeout.current = setTimeout(async () => {
      if (!scriptId || !session) {
        setSyncStatus('offline');
        return;
      }
      const now = new Date().toISOString();
      const { error } = await supabase
        .from('scripts')
        .update({ content: updatedBlocks, title: updatedTitle, updated_at: now })
        .eq('id', scriptId);

      if (!error) {
        setSyncStatus('saved');
        setScriptsList(prev => prev.map(s => s.id === scriptId ? { ...s, title: updatedTitle, content: updatedBlocks, updated_at: now } : s));
      } else {
        setSyncStatus('offline');
      }
    }, 1000);
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setAuthError(error.message);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setScriptId(null);
  };

  const autoResize = (el) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  };

  useEffect(() => {
    blocks.forEach(b => autoResize(document.getElementById('block-' + b.id)));
  }, [blocks, viewMode]);

  const handleTextChange = (id, newText) => {
    const updated = blocks.map(block => {
      if (block.id !== id) return block;
      let newType = block.type;
      if (/^(INT\.|EXT\.|INT\/EXT\.|I\/E\.)/i.test(newText)) {
        newType = 'scene-heading';
      } else if (/^\(.*\)$/.test(newText.trim())) {
        newType = 'parenthetical';
      } else if (/TO:$/i.test(newText.trim())) {
        newType = 'transition';
      }
      return { ...block, text: newText, type: newType, revised: revisionMode ? true : block.revised };
    });
    setBlocks(updated);
    triggerCloudSync(updated, title);
  };

  const changeBlockType = (id, newType) => {
    const updated = blocks.map(b => b.id === id ? { ...b, type: newType } : b);
    setBlocks(updated);
    triggerCloudSync(updated, title);
    const el = document.getElementById('block-' + id);
    if (el) el.focus();
  };

  const addBlockAfter = (index, currentType) => {
    const newBlock = {
      id: crypto.randomUUID(),
      type: NEXT_ELEMENT[currentType] || 'action',
      text: '',
      revised: revisionMode
    };
    const updated = [...blocks];
    updated.splice(index + 1, 0, newBlock);
    setBlocks(updated);
    setActiveBlockId(newBlock.id);
    triggerCloudSync(updated, title);
    setTimeout(() => {
      const el = document.getElementById('block-' + newBlock.id);
      if (el) el.focus();
    }, 15);
  };

  const deleteBlock = (id) => {
    if (blocks.length <= 1) return;
    const updated = blocks.filter(b => b.id !== id);
    setBlocks(updated);
    triggerCloudSync(updated, title);
  };

  const handleKeyDown = (e, index, block) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      addBlockAfter(index, block.type);
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const nextType = ELEMENT_CYCLE[(ELEMENT_CYCLE.indexOf(block.type) + 1) % ELEMENT_CYCLE.length];
      changeBlockType(block.id, nextType);
    }
    if (e.key === 'Backspace' && block.text === '' && blocks.length > 1) {
      e.preventDefault();
      const prevBlock = blocks[Math.max(0, index - 1)];
      deleteBlock(block.id);
      setTimeout(() => {
        const el = document.getElementById('block-' + prevBlock.id);
        if (el) el.focus();
      }, 15);
    }
  };

  const exportToFDX = () => {
    const typeMap = {
      'scene-heading': 'Scene Heading',
      'action': 'Action',
      'character': 'Character',
      'parenthetical': 'Parenthetical',
      'dialogue': 'Dialogue',
      'transition': 'Transition'
    };

    const paragraphs = blocks.map(b => {
      const safeText = b.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const pType = typeMap[b.type] || 'Action';
      return '\n    <Paragraph Type="' + pType + '">\n      <Text>' + safeText + '</Text>\n    </Paragraph>';
    }).join('');

    const fdxContent = '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<FinalDraft DocumentType="Script" Template="No" Version="5">\n  <Content>' + paragraphs + '\n  </Content>\n</FinalDraft>';

    const blob = new Blob([fdxContent], { type: 'application/xml;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = title.toLowerCase().replace(/\s+/g, '_') + '.fdx';
    link.click();
  };

  const importFromFDX = (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(e.target.result, 'text/xml');
      const paragraphs = Array.from(xmlDoc.getElementsByTagName('Paragraph'));

      const reverseMap = {
        'Scene Heading': 'scene-heading',
        'Action': 'action',
        'Character': 'character',
        'Parenthetical': 'parenthetical',
        'Dialogue': 'dialogue',
        'Transition': 'transition'
      };

      const importedBlocks = paragraphs.map(p => ({
        id: crypto.randomUUID(),
        type: reverseMap[p.getAttribute('Type')] || 'action',
        text: Array.from(p.getElementsByTagName('Text')).map(t => t.textContent).join(''),
        revised: false
      }));

      const newTitle = file.name.replace(/\.fdx$/i, '').toUpperCase();
      await createNewScript(newTitle, importedBlocks);
    };
    reader.readAsText(file);
  };

  if (authLoading) {
    return (
      <div className="h-screen bg-stone-950 text-stone-300 flex items-center justify-center font-sans">
        Loading your studio...
      </div>
    );
  }

  if (!session && import.meta.env.VITE_SUPABASE_URL) {
    return (
      <div className="min-h-screen bg-stone-950 text-stone-100 flex items-center justify-center p-4 font-sans">
        <form onSubmit={handleLogin} className="w-full max-w-sm bg-stone-900 border border-stone-800 rounded-xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-lg">
            <Lock className="w-5 h-5" /> Private Screenwriting Studio
          </div>
          <p className="text-xs text-stone-400">Sign in to sync your scripts across devices.</p>
          {authError && <div className="text-xs bg-rose-950 border border-rose-800 text-rose-300 p-2.5 rounded">{authError}</div>}
          <div>
            <label className="block text-xs text-stone-400 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-stone-950 border border-stone-800 rounded px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="block text-xs text-stone-400 mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-stone-950 border border-stone-800 rounded px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
            />
          </div>
          <button
            type="submit"
            className="w-full bg-amber-500 hover:bg-amber-400 text-black font-bold py-2 rounded text-sm transition-colors"
          >
            Unlock Studio
          </button>
        </form>
      </div>
    );
  }

  const activeBlock = blocks.find(b => b.id === activeBlockId) || blocks[0];
  const activeIndex = blocks.findIndex(b => b.id === activeBlockId);

  return (
    <div className="flex flex-col md:flex-row h-screen bg-stone-900 text-stone-100 font-sans">
      <datalist id="smarttype-characters">
        {smartTypeCharacters.map(c => <option key={c} value={c} />)}
      </datalist>
      <datalist id="smarttype-locations">
        {smartTypeLocations.map(l => <option key={l} value={l} />)}
      </datalist>

      <aside className="w-full md:w-64 bg-stone-950 border-b md:border-r border-stone-800 p-3 md:p-4 max-h-32 md:max-h-none overflow-y-auto shrink-0">
        <div className="flex items-center justify-between mb-2 md:mb-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
            Scenes ({blocks.filter(b => b.type === 'scene-heading').length})
          </h2>
          <button
            onClick={() => setViewMode(viewMode === 'script' ? 'cards' : 'script')}
            className="flex items-center gap-1 text-xs bg-stone-800 hover:bg-stone-700 px-2 py-1 rounded text-amber-400"
          >
            {viewMode === 'script' ? <><LayoutGrid className="w-3 h-3" /> Index Cards</> : <><FileText className="w-3 h-3" /> Script View</>}
          </button>
        </div>
        <ul className="space-y-1 text-xs md:text-sm">
          {blocks.filter(b => b.type === 'scene-heading').map((scene, idx) => (
            <li
              key={scene.id}
              onClick={() => {
                setViewMode('script');
                setTimeout(() => {
                  const el = document.getElementById('block-' + scene.id);
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }, 20);
              }}
              className="cursor-pointer hover:text-amber-400 truncate text-stone-300 py-0.5"
            >
              {idx + 1}. {scene.text || 'UNTITLED SCENE'}
            </li>
          ))}
        </ul>
      </aside>

      <main className="flex-1 flex flex-col overflow-hidden relative">
        <header className="bg-stone-950 border-b border-stone-800 px-3 md:px-6 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowScriptsMenu(!showScriptsMenu)}
              title="My Scripts"
              className="p-1.5 bg-stone-800 hover:bg-stone-700 rounded text-amber-400"
            >
              <FolderOpen className="w-4 h-4" />
            </button>
            <input
              value={title}
              onChange={(e) => { setTitle(e.target.value); triggerCloudSync(blocks, e.target.value); }}
              className="bg-transparent font-bold text-sm md:text-lg focus:outline-none text-stone-100 w-40 md:w-auto"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 md:gap-2 text-xs">
            <span className="flex items-center gap-1 text-stone-400 mr-1">
              {syncStatus === 'saved' && <><Cloud className="w-4 h-4 text-emerald-400" /> <span className="hidden sm:inline">Synced</span></>}
              {syncStatus === 'saving' && <><Save className="w-4 h-4 text-amber-400 animate-pulse" /> <span className="hidden sm:inline">Syncing</span></>}
              {syncStatus === 'offline' && <><CloudOff className="w-4 h-4 text-rose-400" /> <span className="hidden sm:inline">Local</span></>}
            </span>
            <button
              onClick={() => setRevisionMode(!revisionMode)}
              className={'px-2 py-1.5 rounded font-medium ' + (revisionMode ? 'bg-amber-500 text-black' : 'bg-stone-800 text-stone-300')}
            >
              Rev: {revisionMode ? 'ON' : 'OFF'}
            </button>
            <label className="flex items-center gap-1 bg-stone-800 hover:bg-stone-700 px-2 py-1.5 rounded cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Import .FDX
              <input type="file" accept=".fdx" onChange={importFromFDX} className="hidden" />
            </label>
            <button
              onClick={exportToFDX}
              className="flex items-center gap-1 bg-stone-800 hover:bg-stone-700 px-2 py-1.5 rounded"
            >
              <Download className="w-3.5 h-3.5" /> Export .FDX
            </button>
            {session && (
              <button
                onClick={handleLogout}
                title="Lock Studio"
                className="p-1.5 bg-stone-800 hover:bg-rose-900/60 text-stone-300 rounded"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </header>

        {showScriptsMenu && (
          <div className="bg-stone-900 border-b border-stone-800 p-3 flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => createNewScript('NEW SCREENPLAY', DEFAULT_BLOCKS)}
              className="flex items-center gap-1 bg-amber-500 text-black font-semibold px-2.5 py-1.5 rounded text-xs"
            >
              <FilePlus className="w-3.5 h-3.5" /> New Script
            </button>
            {scriptsList.map(s => (
              <button
                key={s.id}
                onClick={() => selectScript(s)}
                className={'px-2.5 py-1.5 rounded text-xs truncate max-w-[180px] ' + (
                  s.id === scriptId ? 'bg-stone-700 text-amber-400 font-bold' : 'bg-stone-800 text-stone-300'
                )}
              >
                {s.title}
              </button>
            ))}
          </div>
        )}

        {viewMode === 'script' && activeBlock && (
          <div className="bg-stone-900 border-b border-stone-800 px-2 py-1.5 flex items-center gap-1 overflow-x-auto shrink-0">
            {ELEMENT_CYCLE.map(type => (
              <button
                key={type}
                onClick={() => changeBlockType(activeBlock.id, type)}
                className={'px-2 py-1 rounded text-[11px] uppercase font-semibold whitespace-nowrap ' + (
                  activeBlock.type === type ? 'bg-amber-500 text-black' : 'bg-stone-800 text-stone-300'
                )}
              >
                {type.replace('-', ' ')}
              </button>
            ))}
            <button
              onClick={() => addBlockAfter(activeIndex, activeBlock.type)}
              className="ml-auto flex items-center gap-0.5 px-2 py-1 rounded text-[11px] bg-emerald-700 text-white whitespace-nowrap"
            >
              <Plus className="w-3 h-3" /> Line
            </button>
          </div>
        )}

        {viewMode === 'script' ? (
          <div className="flex-1 overflow-y-auto p-2 sm:p-6 md:p-8 flex justify-center bg-stone-900">
            <div
              className="w-full max-w-[8.5in] min-h-[11in] bg-white text-black shadow-2xl py-6 px-4 sm:py-10 sm:px-10 md:py-[1in] md:pr-[1in] md:pl-[1.5in]"
              style={{ fontFamily: '"Courier Prime", "Courier New", Courier, monospace', fontSize: '12pt', lineHeight: '1.15' }}
            >
              {blocks.map((block, index) => (
                                <div
                  key={block.id}
                  className={'relative flex items-start group rounded ' + (block.revised ? 'bg-blue-50/80 ' : '') + (activeBlockId === block.id ? 'ring-1 ring-amber-300/60' : '')}
                >
                  {block.type === 'character' || block.type === 'scene-heading' ? (
                    <input
                      id={'block-' + block.id}
                      list={block.type === 'character' ? 'smarttype-characters' : 'smarttype-locations'}
                      value={block.text}
                      placeholder={block.type.toUpperCase()}
                      onFocus={() => setActiveBlockId(block.id)}
                      onChange={(e) => handleTextChange(block.id, e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, index, block)}
                      className={'w-full bg-transparent focus:outline-none ' + ELEMENT_STYLES[block.type]}
                    />
                  ) : (
                    <textarea
                      id={'block-' + block.id}
                      rows={1}
                      value={block.text}
                      placeholder={block.type.toUpperCase()}
                      onFocus={() => setActiveBlockId(block.id)}
                      onChange={(e) => {
                        handleTextChange(block.id, e.target.value);
                        autoResize(e.target);
                      }}
                      onKeyDown={(e) => handleKeyDown(e, index, block)}
                      className={'w-full resize-none overflow-hidden bg-transparent focus:outline-none ' + ELEMENT_STYLES[block.type]}
                    />
                  )}
                  {block.revised && <span className="text-blue-600 font-bold ml-1 select-none">*</span>}
                  {blocks.length > 1 && (
                    <button
                      onClick={() => deleteBlock(block.id)}
                      title="Delete line"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-stone-400 hover:text-rose-600 p-1 ml-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 md:p-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 content-start">
            {blocks.filter(b => b.type === 'scene-heading').map((scene, idx) => {
              const sceneIndex = blocks.findIndex(b => b.id === scene.id);
              const nextSceneIndex = blocks.findIndex((b, i) => i > sceneIndex && b.type === 'scene-heading');
              const sceneBody = blocks.slice(sceneIndex + 1, nextSceneIndex === -1 ? blocks.length : nextSceneIndex);

              return (
                <div
                  key={scene.id}
                  onClick={() => {
                    setViewMode('script');
                    setTimeout(() => {
                      const el = document.getElementById('block-' + scene.id);
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }, 20);
                  }}
                  className="bg-amber-50 text-stone-900 rounded-lg shadow-lg p-4 border-t-8 border-amber-500 cursor-pointer hover:scale-[1.01] transition-transform h-48 flex flex-col"
                >
                  <div className="font-mono font-bold text-xs uppercase border-b border-stone-300 pb-1.5 mb-2 truncate">
                    #{idx + 1} — {scene.text || 'UNTITLED SCENE'}
                  </div>
                  <p className="font-mono text-xs text-stone-700 overflow-hidden line-clamp-6">
                    {sceneBody.map(b => b.text).join(' ') || 'Empty scene...'}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

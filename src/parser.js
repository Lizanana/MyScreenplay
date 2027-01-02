export const cleanCharName = (name) =>
  (name || '')
    .replace(/\s*\(CONT['’]?D\)\s*$/i, '')
    .replace(/\s*\(V\.O\.\)\s*$/i, '')
    .replace(/\s*\(O\.S\.\)\s*$/i, '')
    .trim()
    .toUpperCase();

export function parseRawScriptText(rawText) {
  const rawLines = (rawText || '').replace(/\r\n/g, '\n').split('\n');
  const result = [];
  let prevType = 'scene';

  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed) {
      prevType = 'blank';
      continue;
    }

    let type = 'action';
    const upper = trimmed.toUpperCase();

    if (/^(INT\.|EXT\.|INT\/EXT\.|I\/E\.|EST\.|\d+\s+INT\.|\d+\s+EXT\.)/i.test(trimmed)) {
      type = 'scene';
    } else if (/^(CUT TO:|FADE IN:|FADE OUT\.|DISSOLVE TO:|SMASH CUT TO:)$/i.test(trimmed) || (trimmed === upper && trimmed.endsWith(':') && trimmed.length < 30)) {
      type = 'transition';
    } else if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
      type = 'parenthetical';
    } else if (
      trimmed === upper &&
      /[A-Z]/.test(trimmed) &&
      trimmed.length <= 35 &&
      !trimmed.endsWith('.') &&
      !trimmed.endsWith('!') &&
      !trimmed.endsWith('?') &&
      !trimmed.endsWith(',')
    ) {
      type = 'character';
    } else if (prevType === 'character' || prevType === 'parenthetical' || prevType === 'dialogue') {
      type = 'dialogue';
    }

    result.push({
      id: String(Date.now() + Math.random() + i),
      type,
      text: type === 'scene' || type === 'character' || type === 'transition' ? upper : trimmed,
    });
    prevType = type;
  }

  return result;
}

export async function parseUploadedFile(file) {
  const name = (file.name || '').toLowerCase();

  if (name.endsWith('.json')) {
    const parsed = JSON.parse(await file.text());
    return Array.isArray(parsed) ? parsed : parsed.lines || [];
  }

  if (name.endsWith('.fdx') || name.endsWith('.xml')) {
    const doc = new DOMParser().parseFromString(await file.text(), 'text/xml');
    const map = { 'Scene Heading': 'scene', Action: 'action', Character: 'character', Parenthetical: 'parenthetical', Dialogue: 'dialogue', Transition: 'transition' };
    return Array.from(doc.getElementsByTagName('Paragraph'))
      .map((p, i) => ({ id: String(Date.now() + i), type: map[p.getAttribute('Type')] || 'action', text: (p.textContent || '').trim() }))
      .filter((l) => l.text);
  }

  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    if (!window.pdfjsLib) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://jsdelivr.net';
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://jsdelivr.net';
    }
    const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    let fullText = '';
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      let lastY = null;
      let buf = '';
      for (const item of content.items) {
        const y = Math.round(item.transform[5]);
        if (lastY !== null && Math.abs(y - lastY) > 6) { fullText += buf.trim() + '\n'; buf = ''; }
        buf += (buf ? ' ' : '') + item.str;
        lastY = y;
      }
      if (buf.trim()) fullText += buf.trim() + '\n';
    }
    return parseRawScriptText(fullText);
  }

  return parseRawScriptText(await file.text());
}

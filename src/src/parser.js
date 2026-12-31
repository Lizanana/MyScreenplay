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

    if (/^(INT\.|EXT\.|INT\/EXT\.|I\/E\.|EST\.)/i.test(trimmed)) {
      type = 'scene';
    } else if (/^(CUT TO:|FADE IN:|FADE OUT\.|DISSOLVE TO:|SMASH CUT TO:)$/i.test(trimmed) || (trimmed === upper && trimmed.endsWith(':') && trimmed.length < 30)) {
      type = 'transition';
    } else if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
      type = 'parenthetical';
    } else if (
      trimmed === upper &&
      /[A-Z]/.test(trimmed) &&
      trimmed.length <= 38 &&
      !trimmed.endsWith('.') &&
      !trimmed.endsWith('!') &&
      !trimmed.endsWith('?')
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
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed.lines)) return parsed.lines;
    throw new Error('Invalid JSON backup');
  }

  if (name.endsWith('.fdx') || name.endsWith('.xml')) {
    const text = await file.text();
    const doc = new DOMParser().parseFromString(text, 'text/xml');
    const paras = Array.from(doc.getElementsByTagName('Paragraph'));
    const map = {
      'Scene Heading': 'scene',
      Action: 'action',
      Character: 'character',
      Parenthetical: 'parenthetical',
      Dialogue: 'dialogue',
      Transition: 'transition',
    };
    return paras
      .map((p, i) => ({
        id: String(Date.now() + i),
        type: map[p.getAttribute('Type')] || 'action',
        text: (p.textContent || '').trim(),
      }))
      .filter((l) => l.text);
  }

  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    if (!window.pdfjsLib) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cloudflare.com';
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cloudflare.com';
    }

    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    let fullText = '';

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      let lastY = null;
      let lineBuf = '';
      for (const item of content.items) {
        const y = Math.round(item.transform[5]);
        if (lastY !== null && Math.abs(y - lastY) > 6) {
          fullText += lineBuf.trim() + '\n';
          lineBuf = '';
        }
        lineBuf += (lineBuf ? ' ' : '') + item.str;
        lastY = y;
      }
      if (lineBuf.trim()) fullText += lineBuf.trim() + '\n';
    }
    return parseRawScriptText(fullText);
  }

  const plain = await file.text();
  return parseRawScriptText(plain);
}

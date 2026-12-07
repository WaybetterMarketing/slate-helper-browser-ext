// Source view: Email and Phone toolbar buttons that turn the email addresses
// or phone numbers in the selection into mailto: / tel: links. Only what's
// found is wrapped ("Call <a href="tel:+15551234567">555-123-4567</a> today"),
// in body text only: not in tags, <style>, <script>, Liquid, or text that's
// already inside a link. With none found, a {{ }} output is linked as written
// (mailto:{{ counselor.email }}) if it's the only one selected or its name
// says email / phone. The buttons are greyed out until something's selected.
(() => {
  const SHP = window.SlateHelperPage;

  const EMAIL = /(?<![\w.%+'-])[\w.%+'-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?![\w-])/g;

  // North American numbers: (555) 123-4567, 555.123.4567, +1 555 123 4567,
  // 1-555-123-4567. Others need a leading +: +44 20 7946 0958. Either can
  // end in an extension: x123, ext. 123, extension 123.
  const NANP = String.raw`(?:\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-]?)\d{3}[\s.-]?\d{4}`;
  const INTL = String.raw`\+\d[\d\s().-]{6,}\d`;
  const EXT = String.raw`(?:\s*,?\s*(?:x|ext\.?|extension)\s*(\d{1,6}))?`;
  const PHONE = new RegExp(String.raw`(?<![\w+])(?:${NANP}|${INTL})${EXT}(?![\w])`, 'gi');

  const phoneHref = (match, ext) => {
    const number = ext ? match.slice(0, match.search(/\s*,?\s*(?:x|ext)/i)) : match;
    const digits = number.replace(/\D/g, '');
    let tel;
    if (number.trim().startsWith('+')) tel = digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
    else if (digits.length === 10) tel = `+1${digits}`;
    else if (digits.length === 11 && digits[0] === '1') tel = `+${digits}`;
    if (!tel) return null;
    return `tel:${tel}${ext ? `;ext=${ext}` : ''}`;
  };

  // Icons from IBM's Carbon icon set (Apache 2.0): email and phone--filled.
  // The original SVGs and the license are in src/vendor/carbon-icons/.
  const KINDS = {
    email: {
      label: 'Email',
      icon: 'M28,6H4A2,2,0,0,0,2,8V24a2,2,0,0,0,2,2H28a2,2,0,0,0,2-2V8A2,2,0,0,0,28,6ZM25.8,8,16,14.78,6.2,8ZM4,24V8.91l11.43,7.91a1,1,0,0,0,1.14,0L28,8.91V24Z',
      title: 'Link selected email addresses (mailto:)',
      none: 'No email address in the selection.',
      find: (text) => [...text.matchAll(EMAIL)].map((m) => ({ from: m.index, to: m.index + m[0].length, href: `mailto:${m[0]}` })),
      liquidName: /e-?mail/i,
      liquidHref: (liquid) => `mailto:${liquid}`,
    },
    phone: {
      label: 'Phone',
      icon: 'M20.33,21.48l2.24-2.24a2.19,2.19,0,0,1,2.34-.48l2.73,1.09a2.18,2.18,0,0,1,1.36,2v5A2.17,2.17,0,0,1,26.72,29C7.59,27.81,3.73,11.61,3,5.41A2.17,2.17,0,0,1,5.17,3H10a2.16,2.16,0,0,1,2,1.36l1.09,2.73a2.16,2.16,0,0,1-.47,2.34l-2.24,2.24S11.67,20.4,20.33,21.48Z',
      title: 'Link selected phone numbers (tel:)',
      none: 'No phone number in the selection. Numbers outside North America need a leading +.',
      find: (text) => [...text.matchAll(PHONE)]
        .map((m) => ({ from: m.index, to: m.index + m[0].length, href: phoneHref(m[0], m[1]) }))
        .filter((m) => m.href),
      liquidName: /phone|tel|mobile|cell/i,
      liquidHref: (liquid) => `tel:${liquid}`,
    },
  };

  // Is this offset of the document inside an <a> element: after an <a …>
  // with no </a> since?
  const inLink = (doc, offset) => {
    const before = doc.slice(0, offset).toLowerCase();
    const open = [...before.matchAll(/<a[\s>]/g)].pop()?.index ?? -1;
    return open >= 0 && open > before.lastIndexOf('</a');
  };

  /**
   * The links to make in one selection: [{ from, to, href }] as offsets into
   * its text. skipped counts what was found but left alone (already linked).
   */
  const linksIn = (cm, kind, from, text) => {
    const doc = cm.getValue();
    const start = cm.indexFromPos(from);
    const liquid = SHP.cm.liquidSpans(text);
    let skipped = 0;
    // In body text: not in a tag, <style> or <script> (for a {{ }} output,
    // what's just before it), nor in a link already.
    const usable = (m) => {
      if (SHP.cm.context(cm, cm.posFromIndex(start + m.from)) !== 'text') return false;
      if (inLink(doc, start + m.from)) {
        skipped++;
        return false;
      }
      return true;
    };
    let links = kind.find(text)
      .filter((m) => !liquid.some((l) => m.from < l.to && m.to > l.from))
      .filter(usable);
    if (!links.length) {
      const outputs = liquid.filter((l) => text.startsWith('{{', l.from)).map((l) => {
        const tag = text.slice(l.from, l.to);
        return { from: l.from, to: l.to, tag, href: kind.liquidHref(tag) };
      });
      const named = outputs.filter((o) => kind.liquidName.test(o.tag));
      links = (named.length ? named : outputs.length === 1 ? outputs : [])
        .filter(usable);
    }
    return { links, skipped };
  };

  const wrap = (text, links) => {
    let out = text;
    for (const { from, to, href } of [...links].sort((a, b) => b.from - a.from)) {
      out = `${out.slice(0, from)}<a href="${href}">${out.slice(from, to)}</a>${out.slice(to)}`;
    }
    return out;
  };

  const link = (cm, kind) => {
    const ranges = cm.listSelections();
    let made = 0;
    let skipped = 0;
    const texts = ranges.map((range) => {
      const from = range.from();
      const text = cm.getRange(from, range.to());
      const found = linksIn(cm, kind, from, text);
      made += found.links.length;
      skipped += found.skipped;
      return wrap(text, found.links);
    });
    if (made) cm.replaceSelections(texts, 'around', '+slate-helper-link');
    else SHP.cm.notice(cm, skipped ? 'That\'s already a link.' : kind.none);
  };

  const className = (id) => `slate-helper-${id}-link`;

  SHP.registerFeature('source-contact-links', () => {
    const kinds = Object.keys(KINDS);
    SHP.onCKEditor((editor) => {
      let after = ['.slate-helper-wrap', '.slate-helper-format', '.cke_button__replace'];
      for (const id of kinds) {
        const kind = KINDS[id];
        SHP.addToolbarButton(editor, {
          className: className(id),
          label: kind.label,
          icon: kind.icon,
          ariaLabel: kind.title,
          title: kind.title,
          after,
          isEnabled: () => !!SHP.sourceEditorOf(editor)?.somethingSelected(),
          onClick: () => {
            const cm = SHP.sourceEditorOf(editor);
            link(cm, kind);
            cm.focus();
          },
        });
        after = [`.${className(id)}`, ...after];
      }
    });
    // Grey the buttons out while nothing's selected.
    const selector = kinds.map((id) => `.${className(id)}`).join(', ');
    SHP.onCodeMirror((cm) => cm.on('cursorActivity', () => {
      cm.getWrapperElement().closest('.cke')?.querySelectorAll(selector).forEach(SHP.updateToolbarButton);
    }));
  });
})();

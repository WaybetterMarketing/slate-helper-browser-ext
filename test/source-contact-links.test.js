import { describe, expect, it } from 'vitest';
import { CodeMirror, setupEditor } from './helpers/codemirror.js';
import { sleep } from './helpers/load.js';

/**
 * A page runtime with these features, then a CKEditor the way Slate builds it:
 * a toolbar with a Source button and a source view holding `value`.
 */
const open = async (features, value, { mode = 'source', options } = {}) => {
  // Page runtimes from earlier tests still watch the old <body>: let their
  // timers run out, then move to a body they don't watch.
  await sleep(40);
  document.body.replaceWith(document.createElement('body'));
  setupEditor(features, '', options);
  document.body.innerHTML = '';
  const cke = document.createElement('div');
  cke.className = 'cke';
  cke.innerHTML = `
    <span class="cke_toolbar"><a class="cke_button cke_button__source cke_button_on">
      <span class="cke_button_icon"></span><span class="cke_button_label">Source</span>
    </a></span>`;
  document.body.append(cke);
  const editor = { mode, status: 'ready', container: { $: cke }, on() {}, once() {} };
  window.CKEDITOR = { instances: { editor1: editor } };
  const cm = CodeMirror(cke, { mode: 'liquid', value });
  await sleep(40); // the DOM watcher's debounce
  return {
    cm,
    email: document.querySelector('.slate-helper-email-link'),
    phone: document.querySelector('.slate-helper-phone-link'),
  };
};

/** Select the first `text` in the editor. */
const select = (cm, text) => {
  const from = cm.getValue().indexOf(text);
  cm.setSelection(cm.posFromIndex(from), cm.posFromIndex(from + text.length));
};

const notice = (cm) => cm.getWrapperElement().querySelector('.slate-helper-notice')?.textContent;

describe('source-contact-links', () => {
  it('is greyed out until something is selected', async () => {
    const { cm, email, phone } = await open(['source-contact-links'], '<p>a@b.edu</p>');
    expect(email.classList.contains('cke_button_disabled')).toBe(true);
    email.click();
    expect(cm.getValue()).toBe('<p>a@b.edu</p>');

    select(cm, 'a@b.edu');
    expect(email.classList.contains('cke_button_disabled')).toBe(false);
    expect(phone.getAttribute('aria-disabled')).toBe('false');
  });

  it('links a selected email address', async () => {
    const { cm, email } = await open(['source-contact-links'], '<p>Email admissions@school.edu.</p>');
    select(cm, 'admissions@school.edu');
    email.click();
    expect(cm.getValue()).toBe('<p>Email <a href="mailto:admissions@school.edu">admissions@school.edu</a>.</p>');
    expect(cm.getSelection()).toBe('<a href="mailto:admissions@school.edu">admissions@school.edu</a>');
  });

  it('wraps only what it finds, every one in the selection', async () => {
    const { cm, email } = await open(['source-contact-links'], '<p>Write to a@b.edu or c.d+e@f.school.org today.</p>');
    select(cm, 'Write to a@b.edu or c.d+e@f.school.org today.');
    email.click();
    expect(cm.getValue()).toBe('<p>Write to <a href="mailto:a@b.edu">a@b.edu</a> or <a href="mailto:c.d+e@f.school.org">c.d+e@f.school.org</a> today.</p>');
  });

  it.each([
    ['(555) 123-4567', 'tel:+15551234567'],
    ['555.123.4567', 'tel:+15551234567'],
    ['555 123 4567', 'tel:+15551234567'],
    ['1-555-123-4567', 'tel:+15551234567'],
    ['+1 (555) 123-4567', 'tel:+15551234567'],
    ['555-123-4567 ext. 89', 'tel:+15551234567;ext=89'],
    ['555-123-4567 x89', 'tel:+15551234567;ext=89'],
    ['+44 20 7946 0958', 'tel:+442079460958'],
  ])('links the phone number %s as %s', async (number, href) => {
    const { cm, phone } = await open(['source-contact-links'], `<p>Call ${number} today</p>`);
    select(cm, `Call ${number} today`);
    phone.click();
    expect(cm.getValue()).toBe(`<p>Call <a href="${href}">${number}</a> today</p>`);
  });

  it('leaves numbers that aren\'t phone numbers', async () => {
    const { cm, phone } = await open(['source-contact-links'], '<p>Room 101, zip 12345-6789, 2024-2025</p>');
    select(cm, 'Room 101, zip 12345-6789, 2024-2025');
    phone.click();
    expect(cm.getValue()).toBe('<p>Room 101, zip 12345-6789, 2024-2025</p>');
    expect(notice(cm)).toMatch(/No phone number/);
  });

  it('skips tags, Liquid and existing links', async () => {
    const value = '<p data-x="a@b.edu">{% if x == "c@d.edu" %}<a href="mailto:e@f.edu">e@f.edu</a> g@h.edu{% endif %}</p>';
    const { cm, email } = await open(['source-contact-links'], value);
    cm.setSelection(cm.posFromIndex(0), cm.posFromIndex(value.length));
    email.click();
    expect(cm.getValue()).toBe(value.replace(' g@h.edu', ' <a href="mailto:g@h.edu">g@h.edu</a>'));
  });

  it('says so when the selection is already a link', async () => {
    const { cm, email } = await open(['source-contact-links'], '<a href="mailto:e@f.edu">e@f.edu</a>');
    select(cm, 'e@f.edu</a>');
    email.click();
    expect(cm.getValue()).toBe('<a href="mailto:e@f.edu">e@f.edu</a>');
    expect(notice(cm)).toBe('That\'s already a link.');
  });

  it('links a lone {{ }} output as written', async () => {
    const { cm, email, phone } = await open(['source-contact-links'], '<p>{{ counselor.email }}</p>\n<p>{{ p }}</p>');
    select(cm, '{{ counselor.email }}');
    email.click();
    select(cm, '{{ p }}');
    phone.click();
    expect(cm.getValue()).toBe('<p><a href="mailto:{{ counselor.email }}">{{ counselor.email }}</a></p>\n<p><a href="tel:{{ p }}">{{ p }}</a></p>');
  });

  it('with several {{ }} outputs, links the ones named for it', async () => {
    const value = '<p>{{ name }}: {{ cell_phone }}, {{ email }}</p>';
    const { cm, phone } = await open(['source-contact-links'], value);
    select(cm, '{{ name }}: {{ cell_phone }}, {{ email }}');
    phone.click();
    expect(cm.getValue()).toBe('<p>{{ name }}: <a href="tel:{{ cell_phone }}">{{ cell_phone }}</a>, {{ email }}</p>');
  });

  it('prefers real addresses over {{ }} outputs', async () => {
    const { cm, email } = await open(['source-contact-links'], '<p>{{ first }} at a@b.edu</p>');
    select(cm, '{{ first }} at a@b.edu');
    email.click();
    expect(cm.getValue()).toBe('<p>{{ first }} at <a href="mailto:a@b.edu">a@b.edu</a></p>');
  });

  it('goes after Wrap, Email then Phone, all icons with an accessible name', async () => {
    await open(['source-wrap-button', 'source-contact-links'], '');
    const buttons = [...document.querySelectorAll('.cke_button')];
    expect(buttons.map((b) => b.className.match(/cke_button__source|slate-helper-[\w-]+/g).pop()))
      .toEqual(['cke_button__source', 'slate-helper-wrap', 'slate-helper-email-link', 'slate-helper-phone-link']);
    for (const button of buttons.slice(1)) {
      expect(button.querySelector('.cke_button_label svg path').getAttribute('d')).toBeTruthy();
      expect(button.querySelector('.cke_button_label').textContent).toBe('');
      expect(button.getAttribute('aria-label')).toMatch(/^(Wrap long lines|Link selected (email addresses|phone numbers))/);
    }
  });

  it('does nothing outside the source view', async () => {
    const { cm, email } = await open(['source-contact-links'], '<p>a@b.edu</p>', { mode: 'wysiwyg' });
    select(cm, 'a@b.edu');
    expect(email.classList.contains('cke_button_disabled')).toBe(true);
    email.click();
    expect(cm.getValue()).toBe('<p>a@b.edu</p>');
  });
});

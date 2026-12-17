function setNativeValue(el, value) {
  const proto = Object.getPrototypeOf(el);
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && descriptor.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function autofillPage(profile) {
  const parts = (profile.name || '').trim().split(/\s+/);
  const firstName = parts[0] || '';
  const lastName = parts.slice(1).join(' ') || '';

  const rules = [
    { regex: /first.?name|fname/i, value: firstName },
    { regex: /last.?name|lname|surname/i, value: lastName },
    { regex: /full.?name|^name$/i, value: profile.name || '' },
    { regex: /email/i, value: profile.email || '' },
    { regex: /phone|mobile|tel/i, value: profile.phone || '' },
    { regex: /linkedin/i, value: profile.linkedin || '' },
    { regex: /location|city|address/i, value: profile.location || '' }
  ];

  let filled = 0;
  const inputs = document.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]), textarea');
  inputs.forEach(el => {
    if (el.disabled || el.readOnly) return;
    const labelText = [
      el.name,
      el.id,
      el.placeholder,
      el.getAttribute('aria-label'),
      el.closest('label')?.textContent
    ].filter(Boolean).join(' ');

    for (const rule of rules) {
      if (rule.value && rule.regex.test(labelText)) {
        setNativeValue(el, rule.value);
        filled++;
        break;
      }
    }
  });
  return filled;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'SKILLBRIDGE_AUTOFILL') {
    const filled = autofillPage(msg.profile || {});
    sendResponse({ ok: true, filled });
  }
});

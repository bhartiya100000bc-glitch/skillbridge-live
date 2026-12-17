const fields = ['name', 'email', 'phone', 'location', 'linkedin'];
const statusEl = document.getElementById('status');

chrome.storage.local.get(['skillbridgeProfile'], res => {
  const p = res.skillbridgeProfile || {};
  fields.forEach(f => {
    if (p[f]) document.getElementById(f).value = p[f];
  });
});

function readProfile() {
  const p = {};
  fields.forEach(f => { p[f] = document.getElementById(f).value.trim(); });
  return p;
}

document.getElementById('save-btn').addEventListener('click', () => {
  chrome.storage.local.set({ skillbridgeProfile: readProfile() }, () => {
    statusEl.textContent = 'Profile saved!';
  });
});

document.getElementById('fill-btn').addEventListener('click', async () => {
  const profile = readProfile();
  chrome.storage.local.set({ skillbridgeProfile: profile });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  chrome.tabs.sendMessage(tab.id, { type: 'SKILLBRIDGE_AUTOFILL', profile }, response => {
    if (chrome.runtime.lastError) {
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }, () => {
        chrome.tabs.sendMessage(tab.id, { type: 'SKILLBRIDGE_AUTOFILL', profile }, res2 => {
          statusEl.textContent = res2 ? `Filled ${res2.filled} fields!` : 'Open a job application page first.';
        });
      });
    } else {
      statusEl.textContent = response ? `Filled ${response.filled} fields!` : 'Done!';
    }
  });
});

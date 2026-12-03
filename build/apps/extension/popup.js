const DEF = { enabled: true, city: "blr", scriptMode: "roman", apiUrl: "http://localhost:3000" };
chrome.storage.sync.get(DEF, (c) => {
  document.getElementById("enabled").checked = c.enabled;
  document.getElementById("city").value = c.city;
  document.getElementById("scriptMode").value = c.scriptMode;
  document.getElementById("apiUrl").value = c.apiUrl;
});
document.getElementById("saveBtn").addEventListener("click", () => {
  chrome.storage.sync.set({
    enabled: document.getElementById("enabled").checked,
    city: document.getElementById("city").value,
    scriptMode: document.getElementById("scriptMode").value,
    apiUrl: document.getElementById("apiUrl").value.trim().replace(/\/$/, ""),
  }, () => (document.getElementById("msg").textContent = "Saved! Refresh tabs."));
});

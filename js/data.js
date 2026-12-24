// JSONBin credentials never enter the browser. Editing uses a separate
// application password kept only in this page's memory.
const API = "https://library-dewey-api.alexmolt.workers.dev/api/locations";
const CACHE_KEY = "dewey_cache_v2";
const CACHE_DURATION = 60 * 60 * 1000;
let dataRevision = null;
let editorToken = null;
try { localStorage.removeItem("admin_key"); } catch {}
function readCache() {
    try {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
        return cached && Array.isArray(cached.record) && /^[a-f0-9]{64}$/.test(cached.revision) ? cached : null;
    } catch { return null; }
}
function writeCache(record, revision) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({record,revision,time:Date.now()})); } catch {}
}
async function loadData(forceRefresh = false) {
    const cache = readCache();
    if (!forceRefresh && cache && Date.now() - cache.time < CACHE_DURATION) {
        dataRevision = cache.revision;
        return cache.record;
    }
    try {
        const response = await fetch(API, {cache:"no-store"});
        if (!response.ok) throw Error("Load failed");
        const data = await response.json();
        if (!Array.isArray(data.record) || !/^[a-f0-9]{64}$/.test(data.revision)) throw Error("Invalid database response");
        dataRevision = data.revision;
        writeCache(data.record, dataRevision);
        return data.record;
    } catch {
        dataRevision = null;
        alert(cache ? "Database unavailable. Showing the last saved copy. Sync before editing." : "Could not load the library database. Try Sync.");
        return cache?.record || [];
    }
}
function updateLock() {
    const button = document.getElementById("btn-lock");
    if (button) button.hidden = !editorToken;
}
document.getElementById("btn-lock")?.addEventListener("click",()=>{editorToken=null;updateLock();});
function requestEditorPassword() {
    const dialog = document.getElementById("edit-auth");
    const password = document.getElementById("edit-password");
    password.value = "";
    return new Promise(resolve=>{
        dialog.addEventListener("close",()=>{
            const result = dialog.returnValue === "unlock" && password.value.trim() ? password.value.trim() : null;
            password.value = "";
            resolve(result);
        },{once:true});
        dialog.returnValue = "";
        dialog.showModal();
        password.focus();
    });
}
async function saveData(locations) {
    if (!dataRevision) { alert("Sync with the database before editing."); return false; }
    const token = editorToken || await requestEditorPassword();
    if (!token) return false;
    try {
        const response = await fetch(API,{
            method:"PUT",
            headers:{"Content-Type":"application/json", "Authorization":"Bearer "+token},
            body:JSON.stringify({record:locations,revision:dataRevision})
        });
        if (response.status===401 || response.status===403) {
            editorToken=null; updateLock(); alert("Incorrect editor password."); return false;
        }
        if (response.status===409) {
            dataRevision=null;
            try {localStorage.removeItem(CACHE_KEY);} catch {}
            alert("Someone else changed the library. Click Sync and try again."); return false;
        }
        if (!response.ok) { alert("The change was not saved. Try again."); return false; }
        const data = await response.json();
        if (!/^[a-f0-9]{64}$/.test(data.revision)) {dataRevision=null;alert("Save could not be confirmed. Click Sync.");return false;}
        dataRevision=data.revision;
        editorToken=token;
        updateLock();
        writeCache(locations,dataRevision);
        return true;
    } catch { dataRevision=null;alert("Save could not be confirmed. Click Sync.");return false; }
}

let locations = [];
let currentSelectedId = null;
let committedLocations = [];
let saveInFlight = false;

// Values from the shared database must be treated as text, not HTML.
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
}

function render() {
    const list = document.getElementById("list");
    list.innerHTML = "";
    locations.forEach(loc => {
        const div = document.createElement("div");
        div.className = "room";
        div.id = loc.id;

        const sortedItems = sortItems(loc.items);
        div.innerHTML = `<b>${escapeHTML(loc.name)}</b><div class="items">${escapeHTML(formatItems(sortedItems))}</div>`;

        div.onclick = () => showDetails(loc.id);
        list.appendChild(div);
    });
}

function showDetails(id) {
    currentSelectedId = id;
    const loc = locations.find(l => l.id === id);

    document.querySelectorAll(".room").forEach(r => r.classList.remove("selected"));
    document.getElementById(id).classList.add("selected");

    let html = `
        <div class="room-header">
            <b id="room-name-display">${escapeHTML(loc.name)}</b>
            <span class="edit-name-btn" title="Edit Room Name">✎</span>
            <div id="inline-name-edit" class="hidden">
                <input type="text" id="inline-name-input" value="${escapeHTML(loc.name)}">
                <button class="confirm-name-btn">✓</button>
            </div>
        </div>
        <div class="tags-container">`;

    const sortedItems = sortItems(loc.items);
    sortedItems.forEach(i => {
        const displayVal = shelfItemText(i);
        const v1 = i.type === "range" ? i.from : i.value;
        const v2 = i.type === "range" ? i.to : '';

        html += `<span class="tag">
                    ${escapeHTML(displayVal)} 
                    <span class="remove-tag" data-type="${escapeHTML(i.type)}" data-v1="${escapeHTML(v1)}" data-v2="${escapeHTML(v2)}">&times;</span>
                 </span>`;
    });

    html += `
        <button class="add-tag-btn" title="Add items">+</button>
        <button class="delete-room-btn">Delete Location</button>
        <div id="inline-add-container" class="hidden">
            <input type="text" id="inline-add-input" placeholder="515.2, 600-700, ס פאב - ס תיל">
            <button class="confirm-add-btn">✓</button>
        </div>
    </div>`;

    document.getElementById("details").innerHTML = html;
}

// --- ДЕЛЕГИРОВАНИЕ СОБЫТИЙ ---
const detailsPanel = document.getElementById("details");

detailsPanel.addEventListener("click", (e) => {
    if (!currentSelectedId || saveInFlight) return;
    const loc = locations.find(l => l.id === currentSelectedId);

    // 1. Удаление тега
    if (e.target.classList.contains("remove-tag")) {
        const type = e.target.dataset.type;
        const v1 = e.target.dataset.v1;
        const v2 = e.target.dataset.v2;

        loc.items = loc.items.filter(i => {
            if (type === "point") return !(i.type === "point" && i.value === v1);
            return !(i.type === "range" && i.from === v1 && i.to === v2);
        });
        finishEdit();
    }
    // 2. Кнопка Плюс (Добавить индексы)
    else if (e.target.classList.contains("add-tag-btn")) {
        e.target.style.display = "none";
        const container = document.getElementById("inline-add-container");
        container.classList.remove("hidden");
        document.getElementById("inline-add-input").focus();
    }
    // 3. Галочка подтверждения (Добавить индексы)
    else if (e.target.classList.contains("confirm-add-btn")) {
        processInlineAdd(loc);
    }
    // 4. Кнопка изменения ИМЕНИ
    else if (e.target.classList.contains("edit-name-btn")) {
        e.target.style.display = "none";
        document.getElementById("room-name-display").style.display = "none";
        const container = document.getElementById("inline-name-edit");
        container.classList.remove("hidden");

        const inputEl = document.getElementById("inline-name-input");
        inputEl.focus();
        inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
    }
    // 5. Галочка подтверждения ИМЕНИ
    else if (e.target.classList.contains("confirm-name-btn")) {
        processNameEdit(loc);
    }
    // 6. Удаление локации
    else if (e.target.classList.contains("delete-room-btn")) {
        const confirmed = confirm(`Delete "${loc.name}" ?`);
        if (!confirmed) return;
        locations = locations.filter(l => l.id !== loc.id);
        finishEdit(true);
    }
});

// Слушаем Enter в обоих инпутах
detailsPanel.addEventListener("keydown", (e) => {
    if (!currentSelectedId || saveInFlight) return;
    const loc = locations.find(l => l.id === currentSelectedId);

    if (e.key === "Enter") {
        if (e.target.id === "inline-add-input") {
            processInlineAdd(loc);
        } else if (e.target.id === "inline-name-input") {
            processNameEdit(loc);
        }
    }
});

// Логика переименования
function processNameEdit(loc) {
    const inputEl = document.getElementById("inline-name-input");
    const newName = inputEl.value.trim();

    if (newName) {
        loc.name = newName;
        finishEdit();
    } else {
        showDetails(currentSelectedId);
    }
}

// Логика добавления тегов
function processInlineAdd(loc) {
    const inputEl = document.getElementById("inline-add-input");
    const inputVal = inputEl.value.trim();

    if (!inputVal) {
        showDetails(currentSelectedId);
        return;
    }

    let newItems;
    try { newItems = parseInput(inputVal); }
    catch (error) { alert(error.message); return; }
    newItems.forEach(newItem => {
        let exists = false;
        if (newItem.type === "point") {
            exists = loc.items.some(i => i.type === "point" && i.value === newItem.value);
        } else if (newItem.type === "range") {
            exists = loc.items.some(i => i.type === "range" && i.from === newItem.from && i.to === newItem.to);
        }
        if (!exists) loc.items.push(newItem);
    });

    finishEdit();
}

async function finishEdit(resetOnSuccess = false) {
    if (saveInFlight) return;
    saveInFlight = true;
    const add = document.getElementById("btn-add-location");
    const sync = document.getElementById("btn-sync");
    add.disabled = true; sync.disabled = true;
    try {
        const proposed = structuredClone(locations);
        const saved = await saveData(proposed);
        if (saved) committedLocations = structuredClone(proposed);
        else locations = structuredClone(committedLocations);
        render();
        if (saved && resetOnSuccess) resetUI();
        else if (currentSelectedId && locations.some(l => l.id === currentSelectedId)) showDetails(currentSelectedId);
        else resetUI();
    } finally {
        saveInFlight = false; add.disabled = false; sync.disabled = false;
    }
}

// --- ПОИСК И ОБЩЕЕ УПРАВЛЕНИЕ ---
function runSearch() {
    let rawQ = document.getElementById("search").value.trim();
    if (!rawQ) return;

    let q = rawQ;

    // ШАГ 1: ПРОВЕРЯЕМ, ЕСТЬ ЛИ БУКВЫ (Английский или Иврит)
    const bareAuthor = /^[א-ת]{3}$/.test(rawQ) && !Object.prototype.hasOwnProperty.call(subjectDictionary, rawQ);
    const fictionQuery = fictionCode(rawQ, true) || (bareAuthor ? fictionCode('ס ' + rawQ, true) : null);
    if (fictionQuery) {
        q = fictionQuery.text;
    } else if (/[a-zA-Zא-ת]/.test(rawQ)) {
        const lowerQ = rawQ.toLowerCase();
        let found = false;
        
        // Ищем введенный текст в словаре
        for (let key in subjectDictionary) {
            if (key.includes(lowerQ)) {
                q = subjectDictionary[key]; // Переводим слово в индекс (например, 004)
                document.getElementById("search").value = `${rawQ} → ${q}`;
                found = true;
                break;
            }
        }
        
        // Если слова нет в словаре - просто сбрасываем цвета и пишем ошибку
        if (!found) {
            document.querySelectorAll(".room").forEach(r => r.classList.remove("main", "secondary"));
            document.getElementById("details").textContent = `Subject "${rawQ}" not found in dictionary.`;
            currentSelectedId = null;
            return;
        }
    } else {
        // Если ввели цифры - чистим от невидимых символов
        q = rawQ.replace(/[^\d.\-]/g, '');
    }

    // ШАГ 2: СТАНДАРТНЫЙ, РАБОЧИЙ ПОИСК
    document.querySelectorAll(".room").forEach(r => r.classList.remove("main", "secondary"));

    let results = locations.map(l => ({ ...l, score: matchDewey(l, q) }))
        .filter(l => l.score > 0)
        .sort((a, b) => b.score - a.score);

    if (results.length) {
        document.getElementById(results[0].id).classList.add("main");
        showDetails(results[0].id);
        results.slice(1).forEach(r => document.getElementById(r.id).classList.add("secondary"));
    } else {
        document.getElementById("details").innerHTML = "No matches found";
        currentSelectedId = null;
    }
}

function resetUI() {
    document.getElementById("search").value = "";
    document.querySelectorAll(".room").forEach(r => r.classList.remove("main", "secondary", "selected"));
    document.getElementById("details").innerHTML = "Click a location to see all books... (Click items to edit)";
    currentSelectedId = null;
}

document.getElementById("btn-add-location").addEventListener("click", () => {
    if (saveInFlight) return;
    const name = prompt("Location name:");
    if (!name || !name.trim()) return;

    const id = "loc_" + Date.now();
    locations.push({
        id,
        name: name.trim(),
        items: []
    });

    finishEdit();
});

// --- EVENT LISTENERS ---
document.getElementById("btn-search").addEventListener("click", runSearch);
document.getElementById("btn-reset").addEventListener("click", resetUI);
document.getElementById("search").addEventListener("keydown", (e) => {
    if (e.key === "Enter") runSearch();
});
document.getElementById("btn-sync").addEventListener("click", () => {
    initApp(true); // Параметр true заставит браузер игнорировать кэш и скачать свежее
});

// Запуск с настоящим кэшированием (срок годности - 1 час)
async function initApp(forceRefresh = false) {
    if (saveInFlight) return;
    const list = document.getElementById("list");
    list.innerHTML = "<div class='loading-state'>Loading database...</div>";
    locations = await loadData(forceRefresh);
    committedLocations = structuredClone(locations);
    render();
    resetUI();
}
initApp();

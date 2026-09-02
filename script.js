/**
 * Notka-haitarin sävelasteikko MIDI-numeroina.
 * Äänet: Gb3, Ab3, Bb3, Cb4 (B3), Db4, D4, Eb4, F4, Gb4, Ab4, Bb4, Cb5 (B4), Db5, Eb5, F5, Gb5, Ab5, Bb5, Cb6 (B5)
 */
const NOTKA_MIDI_SET = new Set([
    54, 56, 58, 59, 61, 62, 63, 65, 66, 68, 70, 71, 73, 75, 77, 78, 80, 82, 83
]);

let abcDatabase = [];
let currentTuneABC = "";

// Sävellajien kiinteät etumerkit
const KEY_SIGNATURES = {
    'C': {}, 'AM': {}, 'HP': {}, 'Hp': {},
    'G': { 'F': 1 }, 'EM': { 'F': 1 },
    'D': { 'F': 1, 'C': 1 }, 'BM': { 'F': 1, 'C': 1 },
    'A': { 'F': 1, 'C': 1, 'G': 1 }, 'F#M': { 'F': 1, 'C': 1, 'G': 1 },
    'E': { 'F': 1, 'C': 1, 'G': 1, 'D': 1 }, 'C#M': { 'F': 1, 'C': 1, 'G': 1, 'D': 1 },
    'B': { 'F': 1, 'C': 1, 'G': 1, 'D': 1, 'A': 1 }, 'G#M': { 'F': 1, 'C': 1, 'G': 1, 'D': 1, 'A': 1 },
    'F#': { 'F': 1, 'C': 1, 'G': 1, 'D': 1, 'A': 1, 'E': 1 }, 'D#M': { 'F': 1, 'C': 1, 'G': 1, 'D': 1, 'A': 1, 'E': 1 },
    'C#': { 'F': 1, 'C': 1, 'G': 1, 'D': 1, 'A': 1, 'E': 1, 'B': 1 }, 'A#M': { 'F': 1, 'C': 1, 'G': 1, 'D': 1, 'A': 1, 'E': 1, 'B': 1 },
    'F': { 'B': -1 }, 'DM': { 'B': -1 },
    'BB': { 'B': -1, 'E': -1 }, 'GM': { 'B': -1, 'E': -1 },
    'EB': { 'B': -1, 'E': -1, 'A': -1 }, 'CM': { 'B': -1, 'E': -1, 'A': -1 },
    'AB': { 'B': -1, 'E': -1, 'A': -1, 'D': -1 }, 'FM': { 'B': -1, 'E': -1, 'A': -1, 'D': -1 },
    'DB': { 'B': -1, 'E': -1, 'A': -1, 'D': -1, 'G': -1 }, 'BBM': { 'B': -1, 'E': -1, 'A': -1, 'D': -1, 'G': -1 },
    'GB': { 'B': -1, 'E': -1, 'A': -1, 'D': -1, 'G': -1, 'C': -1 }, 'EBM': { 'B': -1, 'E': -1, 'A': -1, 'D': -1, 'G': -1, 'C': -1 },
    'CB': { 'B': -1, 'E': -1, 'A': -1, 'D': -1, 'G': -1, 'C': -1, 'F': -1 }, 'ABM': { 'B': -1, 'E': -1, 'A': -1, 'D': -1, 'G': -1, 'C': -1, 'F': -1 }
};

const DATA_URLS = [
    "sessionSet01.js", "esavelmat_kansantanssit.js", "esavelmat_kansantanssit2.js", "esavelmat_kjs.js",
    "chinese1.js", "sessionSet05.js", "sessionSet06.js", "sessionSet07.js", "sessionSet08.js",
    "sessionSet09.js", "sessionSet10.js", "sessionSet11.js", "sessionSet12.js", "sessionSet13.js",
    "sessionSet14.js", "sessionSet15.js", "sessionSet16.js", "sessionSet17.js", "sessionSet18.js",
    "extrasetti5.js", "esavelmat_ls1.js", "esavelmat_ls2.js", "esavelmat_ls3.js", "esavelmat_ls4.js",
    "esavelmat_rs1.js", "esavelmat_rs2.js", "esavelmat_rs2_laaja.js", "suomitest3.js", "richardrobinsonbook.js",
    "sekalaista01.js", "FinnishTunes.js", "FinnishTunes2.js", "fsfolkdiktning01.js", "fsfolkdiktning02.js",
    "swedish2.js", "norway1.js", "dansk1.js", "dansk2.js", "dansk3.js", "abctransposer.js",
    "hardanger.js", "nordbeck.js", "esavelmat_hs1.js", "bluesjazz.js", "folkwikiExtra.js",
    "folkwikiSet1.js", "folkwikiSet2.js", "folkwikiSet3.js"
];

window.addEventListener("DOMContentLoaded", () => {
    loadGistData();
});

async function loadGistData() {
    const loaderContainer = document.getElementById("loader-container");
    const loaderBar = document.getElementById("loader-bar");
    const loaderPercent = document.getElementById("loader-percent");

    if (loaderContainer) loaderContainer.style.display = "block";

    let totalFiles = DATA_URLS.length;
    let loadedFiles = 0;
    const beforeKeys = new Set(Object.keys(window));

    for (let i = 0; i < totalFiles; i++) {
        const url = DATA_URLS[i];
        await loadScript(url).catch(err => console.warn(`Virhe ladattaessa ${url}:`, err));

        loadedFiles++;
        let percent = Math.round((loadedFiles / totalFiles) * 100);
        if (loaderBar) loaderBar.style.width = percent + "%";
        if (loaderPercent) loaderPercent.textContent = percent + "%";
    }

    const afterKeys = Object.keys(window);
    afterKeys.forEach(key => {
        if (!beforeKeys.has(key)) {
            let val = window[key];
            parseAndAddAbcData(val);
        }
    });

    abcDatabase.sort((a, b) => a.title.localeCompare(b.title, 'fi'));

    if (loaderContainer) loaderContainer.style.display = "none";
    initApp();
}

function loadScript(src) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
    });
}

function parseAndAddAbcData(data) {
    if (!data) return;

    if (typeof data === 'string') {
        processAbcString(data);
    } else if (Array.isArray(data)) {
        data.forEach(item => {
            if (typeof item === 'string') {
                processAbcString(item);
            } else if (item && typeof item === 'object') {
                let abcText = item.abc || item.code || item.tune || item.rawAbc || '';
                if (abcText) processAbcString(abcText, item.title);
            }
        });
    } else if (typeof data === 'object') {
        Object.values(data).forEach(val => {
            if (typeof val === 'string') processAbcString(val);
        });
    }
}

function processAbcString(rawContent, defaultTitle = '') {
    const rawTunes = rawContent.split(/(?=\nX:|\r?\nX:|^X:)/);

    rawTunes.forEach(raw => {
        const trimmed = raw.trim();
        if (!trimmed || !trimmed.includes("X:")) return;

        let title = defaultTitle || "Nimetön kappale";
        const titleMatch = trimmed.match(/^T:\s*(.*)$/m);
        if (titleMatch) {
            title = titleMatch[1].trim();
        }

        let key = "C";
        const keyMatch = trimmed.match(/^K:\s*(.*)$/m);
        if (keyMatch) {
            key = keyMatch[1].trim();
        }

        // Estetään identtisten kappaleiden tuplaantuminen tietokannassa
        if (!abcDatabase.some(t => t.title === title && t.rawAbc === trimmed)) {
            abcDatabase.push({
                title: title,
                key: key,
                rawAbc: trimmed
            });
        }
    });
}

function initApp() {
    const filterSelect = document.getElementById('filterSelect');
    const searchInput = document.getElementById('searchInput');

    if (filterSelect) filterSelect.addEventListener('change', renderTuneList);
    if (searchInput) searchInput.addEventListener('input', renderTuneList);

    renderTuneList();
}

function renderTuneList() {
    const filterSelect = document.getElementById('filterSelect');
    const searchInput = document.getElementById('searchInput');
    const listEl = document.getElementById('tuneList');

    if (!listEl) return;

    const filterVal = filterSelect ? filterSelect.value : 'notka';
    const searchQuery = searchInput ? searchInput.value.toLowerCase().trim() : '';

    listEl.innerHTML = '';

    let renderedCount = 0;
    const maxRender = 300;

    for (let i = 0; i < abcDatabase.length; i++) {
        const tune = abcDatabase[i];

        if (searchQuery && !tune.title.toLowerCase().includes(searchQuery)) {
            continue;
        }

        const fitInfo = findBestNotkaTranspose(tune.rawAbc);

        if (filterVal === 'notka' && !fitInfo.canPlay) {
            continue;
        }

        const li = document.createElement('li');
        li.style.cursor = 'pointer';
        li.style.padding = '8px 12px';
        li.style.borderBottom = '1px solid #eee';
        li.style.display = 'flex';
        li.style.justifyContent = 'space-between';
        li.style.alignItems = 'center';

        const titleSpan = document.createElement('span');
        titleSpan.textContent = tune.title;
        titleSpan.style.fontWeight = '500';

        const badge = document.createElement('span');
        badge.style.fontSize = '0.8em';
        badge.style.padding = '3px 8px';
        badge.style.borderRadius = '12px';

        if (fitInfo.canPlay) {
            badge.textContent = fitInfo.transposeOffset === 0 
                ? 'Notka: Kyllä' 
                : `Notka: Kyllä (${fitInfo.transposeOffset > 0 ? '+' : ''}${fitInfo.transposeOffset} ms)`;
            badge.style.backgroundColor = '#e6f4ea';
            badge.style.color = '#137333';
        } else {
            badge.textContent = 'Ei sovi Notkalle';
            badge.style.backgroundColor = '#fce8e6';
            badge.style.color = '#c5221f';
        }

        li.appendChild(titleSpan);
        li.appendChild(badge);

        li.addEventListener('click', () => {
            selectTune(tune, fitInfo);
        });

        listEl.appendChild(li);
        renderedCount++;

        if (renderedCount >= maxRender) break;
    }

    if (renderedCount === 0) {
        listEl.innerHTML = '<li style="padding: 15px; color: #666; text-align: center;">Ei kappaleita annetuilla hakuehdoilla.</li>';
    }
}

function selectTune(tune, fitInfo) {
    currentTuneABC = tune.rawAbc;
    const activeTranspose = fitInfo.canPlay ? fitInfo.transposeOffset : 0;
    
    renderAbc(activeTranspose);

    const modal = document.getElementById('tuneModal');
    const modalTitle = document.getElementById('modalTitle');
    if (modalTitle) modalTitle.textContent = tune.title;
    if (modal) modal.style.display = 'block';
}

function forceFlatsInAbc(abcText, transposeShift) {
    // Rinnakkaiset b-sävellajit puoliasteikkojen mukaan (0, +1, +2, ..., +11)
    const flatKeyMap = {
        0: 'C',
        1: 'Db',
        2: 'D',
        3: 'Eb',
        4: 'E',
        5: 'F',
        6: 'Gb',
        7: 'G',
        8: 'Ab',
        9: 'A',
        10: 'Bb',
        11: 'B'
    };

    // Muunnetaan K:-rivi pakottamalla b-sävellaji ABCJS:lle
    return abcText.replace(/^K:\s*([A-Ga-g][#b]?)(.*)$/m, (match, keyBase, rest) => {
        // Mikäli sävellaji tunnetaan, pakotetaan b-sävellajin nimi
        let cleanKey = keyBase.toUpperCase();
        if (cleanKey === 'F#') cleanKey = 'Gb';
        if (cleanKey === 'C#') cleanKey = 'Db';
        if (cleanKey === 'G#') cleanKey = 'Ab';
        if (cleanKey === 'D#') cleanKey = 'Eb';
        if (cleanKey === 'A#') cleanKey = 'Bb';
        
        return `K: ${cleanKey}${rest}`;
    });
}

function getPitchValue(accidental, noteChar, octaveMarks, keyMap = {}) {
    let baseMap = {
        'C': 60, 'D': 62, 'E': 64, 'F': 65, 'G': 67, 'A': 69, 'B': 71, 'H': 71,
        'c': 72, 'd': 74, 'e': 76, 'f': 77, 'g': 79, 'a': 81, 'b': 83, 'h': 83
    };

    let pitch = baseMap[noteChar];
    if (pitch === undefined) return null;

    if (octaveMarks) {
        for (let char of octaveMarks) {
            if (char === "'") pitch += 12;
            if (char === ",") pitch -= 12;
        }
    }

    if (accidental === '^') pitch += 1;
    else if (accidental === '^^') pitch += 2;
    else if (accidental === '_') pitch -= 1;
    else if (accidental === '__') pitch -= 2;
    else if (accidental === '=') {
        // Luonnollinen sävel
    } else {
        let upperNote = noteChar.toUpperCase();
        if (keyMap[upperNote]) {
            pitch += keyMap[upperNote];
        }
    }

    return pitch;
}

/**
 * Etsii Notka-haitarille sopivan transponoinnin (-12...+12 puoliasteikkoa)
 */
function findBestNotkaTranspose(abcText) {
    const pitches = extractPitchesFromABC(abcText);
    if (pitches.length === 0) return { canPlay: false, transposeOffset: 0 };

    const shiftOrder = [0];
    for (let i = 1; i <= 12; i++) {
        shiftOrder.push(i);
        shiftOrder.push(-i);
    }

    for (let shift of shiftOrder) {
        let fits = pitches.every(pitch => NOTKA_MIDI_SET.has(pitch + shift));
        if (fits) {
            return { canPlay: true, transposeOffset: shift };
        }
    }

    return { canPlay: false, transposeOffset: 0 };
}

function extractPitchesFromABC(abcText) {
    let pitches = [];
    const lines = abcText.split('\n');
    let currentKeyMap = {};

    lines.forEach(line => {
        const trimmed = line.trim();

        if (trimmed.startsWith('K:')) {
            let keyStr = trimmed.substring(2).trim().toUpperCase().replace(/\s+/g, '');
            keyStr = keyStr.replace(/MAJ|MIN|DOR|MIX|LYD|PHR|LOC/g, '');
            currentKeyMap = KEY_SIGNATURES[keyStr] || {};
            return;
        }

        if (/^[A-Z]:/.test(trimmed) || trimmed.startsWith('%')) return;

        const noteRegex = /([\^_=]*)([A-Ga-gHh])([,']*)/g;
        let match;
        while ((match = noteRegex.exec(trimmed)) !== null) {
            let p = getPitchValue(match[1], match[2], match[3], currentKeyMap);
            if (p !== null) {
                pitches.push(p);
            }
        }
    });

    return pitches;
}

/**
 * Renderöi ABC-nuotin pakottaen alennusmerkinnät (b-sävellajit)
 */
function renderAbc(transposeShift = 0) {
    const paper = document.getElementById('paper');
    if (!paper) return;

    if (typeof ABCJS !== 'undefined') {
        // Muokataan ABC-koodi estämään korotukset
        let processedAbc = forceFlatsInAbc(currentTuneABC, transposeShift);

        ABCJS.renderAbc("paper", processedAbc, {
            responsive: "resize",
            visualTranspose: transposeShift,
            /* Pakotetaan ABCJS valitsemaan yksinomaan b-sävellajit transponoinnissa */
            preferredKeyProgressions: ["Db", "Ab", "Eb", "Bb", "F", "Gb", "Cb", "C"],
            format: {
                flataccidental: true
            },
            scale: 1.1
        });
    } else {
        paper.innerHTML = "<p style='color:red;'>ABCJS-kirjastoa ei ole ladattu.</p>";
    }
}

/**
 * Notka-haitarin sävelasteikko MIDI-numeroina.
 * Äänet: Gb3, Ab3, Bb3, Cb4 (B3), Db4, D4, Eb4, F4, Gb4, Ab4, Bb4, Cb5 (B4), Db5, Eb5, F5, Gb5, Ab5, Bb5, Cb6 (B5)
 */
const NOTKA_MIDI_SET = new Set([
    54, 56, 58, 59, 61, 62, 63, 65, 66, 68, 70, 71, 73, 75, 77, 78, 80, 82, 83
]);

let abcDatabase = [];
let currentTuneABC = "";

// Ladattavat tietokantatiedostot
const DATA_URLS = [
    "sessionSet01.js",
    "esavelmat_kansantanssit.js",
    "esavelmat_kansantanssit2.js",
    "esavelmat_kjs.js",
    "chinese1.js",
    "sessionSet05.js",
    "sessionSet06.js",
    "sessionSet07.js",
    "sessionSet08.js",
    "sessionSet09.js",
    "sessionSet10.js",
    "sessionSet11.js",
    "sessionSet12.js",
    "sessionSet13.js",
    "sessionSet14.js",
    "sessionSet15.js",
    "sessionSet16.js",
    "sessionSet17.js",
    "sessionSet18.js",
    "extrasetti5.js",
    "esavelmat_ls1.js",
    "esavelmat_ls2.js",
    "esavelmat_ls3.js",
    "esavelmat_ls4.js",
    "esavelmat_rs1.js",
    "esavelmat_rs2.js",
    "esavelmat_rs2_laaja.js",
    "suomitest3.js",
    "richardrobinsonbook.js",
    "sekalaista01.js",
    "FinnishTunes.js",
    "FinnishTunes2.js",
    "fsfolkdiktning01.js",
    "fsfolkdiktning02.js",
    "swedish2.js",
    "norway1.js",
    "dansk1.js",
    "dansk2.js",
    "dansk3.js",
    "abctransposer.js",
    "hardanger.js",
    "nordbeck.js",
    "esavelmat_hs1.js",
    "bluesjazz.js",
    "folkwikiExtra.js",
    "folkwikiSet1.js",
    "folkwikiSet2.js",
    "folkwikiSet3.js"
];

window.addEventListener("DOMContentLoaded", () => {
    loadGistData();
});

/**
 * Ladataan tiedostot skriptielementteinä ja kerätään globaaleihin muuttujiin määritellyt ABC-tiedot
 */
async function loadGistData() {
    const loaderContainer = document.getElementById("loader-container");
    const loaderBar = document.getElementById("loader-bar");
    const loaderPercent = document.getElementById("loader-percent");

    if (loaderContainer) loaderContainer.style.display = "block";

    let totalFiles = DATA_URLS.length;
    let loadedFiles = 0;

    // Taltioidaan ennen latausta globaalit muuttujat
    const beforeKeys = new Set(Object.keys(window));

    for (let i = 0; i < totalFiles; i++) {
        const url = DATA_URLS[i];
        await loadScript(url).catch(err => console.warn(`Virhe ladattaessa ${url}:`, err));

        loadedFiles++;
        let percent = Math.round((loadedFiles / totalFiles) * 100);
        if (loaderBar) loaderBar.style.width = percent + "%";
        if (loaderPercent) loaderPercent.textContent = percent + "%";
    }

    // Kerätään kaikki latauksen aikana luodut globaalit muuttujat tai taulukot
    const afterKeys = Object.keys(window);
    afterKeys.forEach(key => {
        if (!beforeKeys.has(key)) {
            let val = window[key];
            parseAndAddAbcData(val);
        }
    });

    // Järjestetään kappaleet nimen mukaan
    abcDatabase.sort((a, b) => a.title.localeCompare(b.title, 'fi'));

    if (loaderContainer) loaderContainer.style.display = "none";
    initApp();
}

/**
 * Apufunktio JS-tiedoston dynaamiseen lataamiseen
 */
function loadScript(src) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
    });
}

/**
 * Jäsentää ladatut ABC-merkkijonot tai -taulukot tietokantaan
 */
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

/**
 * Pilkkoo ABC-merkkijonon erillisiksi kappaleiksi (X: ... koodilohkoiksi)
 */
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

        // Varmistetaan ettei lisätä samaa kappaletta tuplana
        if (!abcDatabase.some(t => t.title === title && t.rawAbc === trimmed)) {
            abcDatabase.push({
                title: title,
                key: key,
                rawAbc: trimmed
            });
        }
    });
}

/**
 * Alustaa käyttöliittymän
 */
function initApp() {
    const filterSelect = document.getElementById('filterSelect');
    const searchInput = document.getElementById('searchInput');

    if (filterSelect) filterSelect.addEventListener('change', renderTuneList);
    if (searchInput) searchInput.addEventListener('input', renderTuneList);

    renderTuneList();
}

/**
 * Suodattaa ja näyttää kappaleluettelon
 */
function renderTuneList() {
    const filterSelect = document.getElementById('filterSelect');
    const searchInput = document.getElementById('searchInput');
    const listEl = document.getElementById('tuneList');

    if (!listEl) return;

    const filterVal = filterSelect ? filterSelect.value : 'notka';
    const searchQuery = searchInput ? searchInput.value.toLowerCase().trim() : '';

    listEl.innerHTML = '';

    let renderedCount = 0;
    const maxRender = 300; // Rajoitus maks 300 kappaletta kerralla suorituskyvyn parantamiseksi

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

/**
 * Avaa valitun kappaleen ja renderöi sen transponoituna Notka-haitarille
 */
function selectTune(tune, fitInfo) {
    currentTuneABC = tune.rawAbc;
    const activeTranspose = fitInfo.canPlay ? fitInfo.transposeOffset : 0;
    
    renderAbc(activeTranspose);

    const modal = document.getElementById('tuneModal');
    const modalTitle = document.getElementById('modalTitle');
    if (modalTitle) modalTitle.textContent = tune.title;
    if (modal) modal.style.display = 'block';
}

/**
 * Laskee sävelen MIDI-korkeuden
 */
function getPitchValue(accidental, noteChar, octaveMarks) {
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

/**
 * Poimii kappaleen sävelkorkeudet
 */
function extractPitchesFromABC(abcText) {
    let pitches = [];
    const lines = abcText.split('\n');

    lines.forEach(line => {
        const trimmed = line.trim();
        if (/^[A-Z]:/.test(trimmed) || trimmed.startsWith('%')) return;

        const noteRegex = /([\^_=]*)([A-Ga-gHh])([,']*)/g;
        let match;
        while ((match = noteRegex.exec(trimmed)) !== null) {
            let p = getPitchValue(match[1], match[2], match[3]);
            if (p !== null) {
                pitches.push(p);
            }
        }
    });

    return pitches;
}

/**
 * Renderöi ABC-nuotin automaattisella transponoinnilla
 */
function renderAbc(transposeShift = 0) {
    const paper = document.getElementById('paper');
    if (!paper) return;

    if (typeof ABCJS !== 'undefined') {
        ABCJS.renderAbc("paper", currentTuneABC, {
            responsive: "resize",
            visualTranspose: transposeShift,
            scale: 1.1
        });
    } else {
        paper.innerHTML = "<p style='color:red;'>ABCJS-kirjastoa ei ole ladattu.</p>";
    }
}

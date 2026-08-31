/**
 * Notka-haitarin sävelasteikko MIDI-numeroina.
 * Äänet: Gb3, Ab3, Bb3, Cb4 (B3), Db4, D4, Eb4, F4, Gb4, Ab4, Bb4, Cb5 (B4), Db5, Eb5, F5, Gb5, Ab5, Bb5, Cb6 (B5)
 */
const NOTKA_MIDI_SET = new Set([
    54, 56, 58, 59, 61, 62, 63, 65, 66, 68, 70, 71, 73, 75, 77, 78, 80, 82, 83
]);

let abcDatabase = [];
let currentTuneABC = "";
let tunePitchInfo = []; 

window.addEventListener("DOMContentLoaded", () => {
    fetch('db.abc')
        .then(response => {
            if (!response.ok) throw new Error("db.abc -tiedostoa ei löytynyt.");
            return response.text();
        })
        .then(text => {
            parseAbcDatabase(text);
            initApp();
        })
        .catch(err => {
            console.error(err);
            const listEl = document.getElementById('tuneList');
            if (listEl) listEl.innerHTML = `<li style="color:red; padding:10px;">Virhe ladattaessa tietokantaa: ${err.message}</li>`;
        });
});

/**
 * Jakaa db.abc -tiedoston erillisiin kappaleisiin
 */
function parseAbcDatabase(fullText) {
    const rawTunes = fullText.split(/(?=\nX:|\r?\nX:|^X:)/);
    abcDatabase = [];

    rawTunes.forEach(raw => {
        const trimmed = raw.trim();
        if (!trimmed) return;

        let title = "Nimetön kappale";
        const titleMatch = trimmed.match(/^T:\s*(.*)$/m);
        if (titleMatch) {
            title = titleMatch[1].trim();
        }

        let key = "C";
        const keyMatch = trimmed.match(/^K:\s*(.*)$/m);
        if (keyMatch) {
            key = keyMatch[1].trim();
        }

        abcDatabase.push({
            title: title,
            key: key,
            rawAbc: trimmed
        });
    });

    abcDatabase.sort((a, b) => a.title.localeCompare(b.title, 'fi'));
}

/**
 * Alustaa sovelluksen käyttöliittymän ja tapahtumankuuntelijat
 */
function initApp() {
    const filterSelect = document.getElementById('filterSelect');
    const searchInput = document.getElementById('searchInput');

    if (filterSelect) filterSelect.addEventListener('change', renderTuneList);
    if (searchInput) searchInput.addEventListener('input', renderTuneList);

    renderTuneList();
}

/**
 * Suodattaa ja näyttää kappaleluettelon käyttäjän valintojen mukaan
 */
function renderTuneList() {
    const filterSelect = document.getElementById('filterSelect');
    const searchInput = document.getElementById('searchInput');
    const listEl = document.getElementById('tuneList');

    if (!listEl) return;

    const filterVal = filterSelect ? filterSelect.value : 'all'; // 'notka' tai 'all'
    const searchQuery = searchInput ? searchInput.value.toLowerCase().trim() : '';

    listEl.innerHTML = '';

    abcDatabase.forEach(tune => {
        if (searchQuery && !tune.title.toLowerCase().includes(searchQuery)) {
            return;
        }

        const fitInfo = findBestNotkaTranspose(tune.rawAbc);

        if (filterVal === 'notka' && !fitInfo.canPlay) {
            return;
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
    });
}

/**
 * Avaa valitun kappaleen, transponoi sen automaattisesti ja renderöi nuotit
 */
function selectTune(tune, fitInfo) {
    currentTuneABC = tune.rawAbc;
    
    // Suoritetaan transponointi automaattisesti Notka-haitarille parhaiten sopivaan sävellajiin
    const activeTranspose = fitInfo.canPlay ? fitInfo.transposeOffset : 0;
    
    parseAbcNotes(currentTuneABC);
    renderAbc(activeTranspose);

    const modal = document.getElementById('tuneModal');
    const modalTitle = document.getElementById('modalTitle');
    if (modalTitle) modalTitle.textContent = tune.title;
    if (modal) modal.style.display = 'block';
}

/**
 * Laskee sävelen MIDI-korkeuden ABC-notaation pohjalta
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
 * Etsii transponoinnin (-12...+12 puoliasteikkoa), jolla kappale sopii Notka-haitarille
 */
function findBestNotkaTranspose(abcText) {
    const pitches = extractPitchesFromABC(abcText);
    if (pitches.length === 0) return { canPlay: false, transposeOffset: 0 };

    // Kokeillaan transponointeja järjestyksessä: 0, 1, -1, 2, -2 ... jotta pienin siirtymä valitaan ensin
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
 * Poimii kaikki kappaleen sävelkorkeudet taulukoksi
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
 * Jäsentää sävelet myöhempää käsittelyä varten
 */
function parseAbcNotes(abcText) {
    tunePitchInfo = extractPitchesFromABC(abcText);
}

/**
 * Renderöi ABC-nuotin abcjs-kirjastolla käyttäen automaattista transponointia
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

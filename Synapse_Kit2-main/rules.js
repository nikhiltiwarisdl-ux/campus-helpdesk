export const categories = {
    network: { label: "Network", words: ["wifi", "wi-fi", "internet", "ethernet", "router"] },
    residence: { label: "Hostel & Mess", words: ["hostel", "mess", "warden", "laundry", "lift"] },
    accounts: { label: "Accounts", words: ["fee", "fees", "accounts", "scholarship", "instalment"] },
    student: { label: "Student Office", words: ["id card", "student office", "bus pass", "bonafide"] },
    lab: { label: "Labs", words: ["lab", "practical", "workstation"] },
    exams: { label: "Exams", words: ["exam", "hall ticket", "timetable", "roll number"] },
    other: { label: "Other", words: [] },
};

export const priorities = {
    high: "High",
    medium: "Medium",
    low: "Low",
};

function firstLine(text) {
    return text.split(/\r?\n/, 1)[0];
}

function keywordHits(line, words) {
    return words.reduce((count, word) => {
        const token = new RegExp(`\\b${word}\\b`);
        return count + Number(token.test(line));
    }, 0);
}

export function categoryFor(text) {
    const line = firstLine(text);
    if (!/^\S(?:.*\S)?$/.test(line)) return "other";
    let best = "other";
    let points = 0;
    for (const [key, category] of Object.entries(categories)) {
        const score = keywordHits(line, category.words);
        if (score > points) {
            best = key;
            points = score;
        }
    }
    return best;
}

export function priorityFor(text) {
    const note = text.toLowerCase();
    if (note.includes("urgent")) return "high";
    if (/\b(?:stopped|can't open|doesn't open|wrong room)\b/.test(note)) return "medium";

    return "low";
}

const storageKey = "campus-helpdesk-workspace-v2";

/* ===== BACKEND SYNC (added) ===== */
let cache = null;
let online = false;
let pending = 0;
let timer;

const stable = value => JSON.stringify(value, (key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
        : item);

async function hydrate() {
    try {
        const response = await fetch("/api/state", { cache: "no-store" });
        if (!response.ok) throw new Error("backend unavailable");
        const data = await response.json();
        cache = {
            submissions: Array.isArray(data.submissions) ? data.submissions : [],
            reviews: data.reviews && typeof data.reviews === "object" ? data.reviews : {},
        };
        online = true;
        timer ??= setInterval(pull, 4000);
    } catch {
        online = false;
    }
}

async function pull() {
    if (!online || pending || document.activeElement?.closest?.("form")) return;
    try {
        const response = await fetch("/api/state", { cache: "no-store" });
        if (!response.ok) return;
        const fresh = await response.json();
        if (pending || stable(fresh) === stable(cache)) return;
        cache = fresh;
        window.dispatchEvent(new StorageEvent("storage", { key: storageKey }));
    } catch {
        /* try again on the next tick */
    }
}

function sendToBackend(data) {
    const before = cache ?? { submissions: [], reviews: {} };
    const known = new Set(before.submissions.map(item => item.id));
    const reviews = {};
    for (const [id, review] of Object.entries(data.reviews)) {
        if (stable(review) !== stable(before.reviews[id])) reviews[id] = review;
    }
    const body = { submissions: data.submissions.filter(item => !known.has(item.id)), reviews };
    cache = data;
    pending++;
    fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    })
        .then(response => { if (!response.ok) throw new Error("sync failed"); })
        .catch(() => { online = false; cache = null; })
        .finally(() => { pending--; });
}
/* ===== END BACKEND SYNC ===== */

export const accounts = [
    { id: "staff", name: "Meghna Rao", role: "Staff", label: "Meghna Rao · Helpdesk staff" },
    { id: "aman", name: "Aman Verma", role: "Student", label: "Aman Verma · Student" },
    { id: "sara", name: "Sara Khan", role: "Student", label: "Sara Khan · Student" },
];

export const statuses = {
    new: "New", assigned: "Assigned", active: "In progress", waiting: "Waiting on student", resolved: "Resolved",
};

export const teams = {
    network: "Network Services", facilities: "Facilities & Hostel", accounts: "Accounts Office",
    student: "Student Services", labs: "Lab Support", exams: "Exam Cell", safety: "Safety Cell",
};

export const availablePriorities = { high: "High", medium: "Medium", low: "Low" };

function readLocal() {
        if (cache) return structuredClone(cache);
    try {
        const value = JSON.parse(localStorage.getItem(storageKey) || "{}");
        return {
            submissions: Array.isArray(value?.submissions) ? value.submissions : [],
            reviews: value?.reviews && typeof value.reviews === "object" ? value.reviews : {},
        };
    } catch {
        return { submissions: [], reviews: {} };
    }
}

function validMessage(entry) {
    return entry && typeof entry.id === "string" && typeof entry.sender === "string" &&
        typeof entry.text === "string" && !Number.isNaN(Date.parse(entry.receivedAt));
}

export async function readSeed() {
        await hydrate();
    const response = await fetch("./data/messages.json");
    if (!response.ok) throw new Error("Sample data could not be loaded.");
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.some(entry => !validMessage(entry))) {
        throw new Error("Sample data should contain complete messages.");
    }
    return rows.map(entry => ({
        ...entry,
        studentId: accounts.find(account => account.role === "Student" && account.name === entry.sender)?.id ?? "",
        subject: entry.text.split(/\r?\n/, 1)[0].slice(0, 78),
        location: "",
        channel: "Imported message",
    }));
}

function persist(data) {
    localStorage.setItem(storageKey, JSON.stringify(data));
    if (online) sendToBackend(data);
}

export function allRequests(seed) {
    const saved = readLocal();
    return [...saved.submissions, ...seed].map(entry => ({
        ...entry,
        review: { category: "", priority: "", team: "", handoff: "", status: "new", updates: [], ...saved.reviews[entry.id] },
    }));
}

export function submitRequest({ reporter, subject, location, text }, actor) {
    const saved = readLocal();
    const id = "REQ-" + crypto.randomUUID().slice(0, 8).toUpperCase();
    const staff = actor.role === "Staff";
    const request = {
        id, subject, location, text, sender: staff ? reporter : actor.name,
        studentId: staff ? (accounts.find(account => account.role === "Student" &&
            account.name.toLowerCase() === reporter.toLowerCase())?.id ?? "") : actor.id,
        channel: staff ? "Desk intake" : "Student portal",
        receivedAt: new Date().toISOString(),
    };
    persist({ ...saved, submissions: [request, ...saved.submissions] });
    return id;
}

export function saveReview(id, changes, actor) {
    if (actor.role !== "Staff") throw new Error("Only desk staff can update a request.");
    const saved = readLocal();
    const previous = saved.reviews[id] ?? {};
    saved.reviews[id] = { ...previous, ...changes };
    persist(saved);
}

export function sendUpdate(id, text, actor) {
    if (actor.role !== "Staff") throw new Error("Only desk staff can send updates.");
    const saved = readLocal();
    const previous = saved.reviews[id] ?? {};
    const update = { text, author: actor.name, at: new Date().toISOString() };
    saved.reviews[id] = { ...previous, updates: [...(previous.updates ?? []), update] };
    persist(saved);
}

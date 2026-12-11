import { categories } from "./rules.js";
import { availablePriorities, statuses, teams } from "./store.js";
import { suggestTriage } from "./ai.js";

export function el(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
}

export function options(select, values, emptyLabel) {
    select.replaceChildren();
    for (const [key, label] of Object.entries(emptyLabel ? { "": emptyLabel, ...values } : values)) {
        const option = el("option", label);
        option.value = key;
        select.append(option);
    }
}

const categoryNames = Object.fromEntries(Object.entries(categories).map(([key, item]) => [key, item.label]));
const dateFormat = new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
});
const when = value => dateFormat.format(new Date(value));

function action(label, click, className) {
    const button = el("button", label, className);
    button.type = "button";
    button.addEventListener("click", click);
    return button;
}

function statusPill(status) {
    return el("span", statuses[status], "pill pill-" + status);
}

export function renderList(container, requests, selected, staff, choose) {
    container.replaceChildren();
    if (!requests.length) {
        container.append(el("p", "No requests match this view.", "empty"));
        return;
    }
    for (const request of requests) {
        const row = action(undefined, () => choose(request.id), "request-row");
        row.dataset.id = request.id;
        row.setAttribute("aria-current", String(request.id === selected));
        const meta = el("span", request.id + " · " + (staff ? request.sender : when(request.receivedAt)), "row-meta");
        const title = el("strong", request.subject);
        const badges = el("span", undefined, "badges");
        badges.append(statusPill(request.review.status));
        if (staff && request.review.priority) {
            badges.append(el("span", availablePriorities[request.review.priority], "priority priority-" + request.review.priority));
        }
        row.append(meta, title, badges);
        container.append(row);
    }
}

function labeled(labelText, control) {
    const label = el("label", labelText);
    label.append(control);
    return label;
}

function selector(name, values, current, emptyLabel) {
    const select = el("select");
    select.name = name;
    options(select, values, emptyLabel);
    select.value = current;
    return select;
}

function submitButton(label) {
    const button = el("button", label, "primary");
    button.type = "submit";
    return button;
}

function assistant(request, reviewForm, replyBox) {
    const panel = el("section", undefined, "assistant");
    const header = el("div", undefined, "assistant-head");
    header.append(el("h3", "Triage assistant"), el("span", "Trial build", "assistant-label"));
    const hint = el("p", "Preview a suggested category, priority, and handoff. Staff still decide what goes to the assigned team.");
    const result = el("p", "", "assistant-result");
    result.setAttribute("role", "status");
    const draftArea = el("div", undefined, "draft-area");
    const generate = action("Generate AI draft", async () => {
        generate.disabled = true;
        result.textContent = "Preparing a draft…";
        draftArea.replaceChildren();
        try {
            const { id, subject, location, text, review } = request;
            const proposed = await suggestTriage({
                id, subject, location, text,
                current: { category: review.category, priority: review.priority, team: review.team },
            });
            if (!proposed) {
                result.textContent = "The assistant isn’t connected yet. Continue with manual triage.";
                return;
            }
            result.textContent = "Review the recommendation before using it.";
            const summary = el("dl", undefined, "recommendation");
            for (const [label, item] of [
                ["Category", categoryNames[proposed.category]],
                ["Priority", availablePriorities[proposed.priority]],
                ["Team", teams[proposed.team]],
                ["Reason", proposed.reason],
                ["Handoff", proposed.handoff],
                ["Proposed reply", proposed.reply],
            ]) {
                if (typeof item === "string" && item) summary.append(el("dt", label), el("dd", item));
            }
            const apply = action("Use draft in review", () => {
                const fields = reviewForm.elements;
                if (Object.hasOwn(categoryNames, proposed.category)) fields.category.value = proposed.category;
                if (Object.hasOwn(availablePriorities, proposed.priority)) fields.priority.value = proposed.priority;
                if (Object.hasOwn(teams, proposed.team)) fields.team.value = proposed.team;
                if (typeof proposed.handoff === "string") fields.handoff.value = proposed.handoff.slice(0, fields.handoff.maxLength);
                if (typeof proposed.reply === "string") replyBox.value = proposed.reply.slice(0, replyBox.maxLength);
                result.textContent = "Copied to editable fields. Review and save the triage or send the reply when ready.";
                fields.category.focus();
            });
            draftArea.append(summary, apply);
        } catch {
            result.textContent = "The assistant couldn’t prepare a draft. Continue with manual triage.";
        } finally {
            generate.disabled = false;
        }
    }, "assistant-button");
    panel.append(header, hint, generate, result, draftArea);
    return panel;
}

function manualReview(request, onSave) {
    const { review } = request;
    const form = el("form", undefined, "review-form");
    form.setAttribute("aria-label", "Manual triage");
    const grid = el("div", undefined, "review-fields");
    grid.append(
        labeled("Category", selector("category", categoryNames, review.category, "Choose category")),
        labeled("Priority", selector("priority", availablePriorities, review.priority, "Choose priority")),
        labeled("Assign to team", selector("team", teams, review.team, "Unassigned")),
        labeled("Status", selector("status", statuses, review.status)),
    );
    const handoff = el("textarea");
    handoff.name = "handoff";
    handoff.value = review.handoff;
    handoff.maxLength = 600;
    handoff.rows = 2;
    handoff.placeholder = "Tell the receiving team what to check or do.";
    form.append(el("h3", "Manual triage"), grid, labeled("Team handoff", handoff), submitButton("Save triage"));
    form.addEventListener("submit", event => {
        event.preventDefault();
        onSave(Object.fromEntries(new FormData(form)));
    });
    return form;
}

function updateComposer(onSend) {
    const form = el("form", undefined, "reply-form");
    const reply = el("textarea");
    reply.name = "reply";
    reply.maxLength = 1200;
    reply.rows = 3;
    reply.required = true;
    reply.placeholder = "Tell the student what happens next.";
    form.append(labeled("Reply to student", reply), submitButton("Send update"));
    form.addEventListener("submit", event => {
        event.preventDefault();
        const text = reply.value.trim();
        if (text) onSend(text);
    });
    return { form, reply };
}

function history(updates) {
    const section = el("section", undefined, "thread");
    section.append(el("h3", "Updates"));
    if (!updates.length) {
        section.append(el("p", "No updates have been sent.", "muted"));
    }
    for (const update of updates) {
        const article = el("article", undefined, "update");
        article.append(el("p", update.author + " · " + when(update.at), "row-meta"), el("p", update.text, "original"));
        section.append(article);
    }
    return section;
}

export function renderTicket(container, request, staff, onSave, onSend) {
    container.replaceChildren();
    if (!request) {
        container.append(el("p", "Select a request to see its details.", "empty"));
        return;
    }
    const cap = el("header", undefined, "ticket-head");
    const metadata = el("div", undefined, "ticket-meta");
    metadata.append(el("span", request.id), statusPill(request.review.status));
    cap.append(metadata, el("h2", request.subject),
        el("p", request.sender + " · " + request.channel + " · " + when(request.receivedAt), "muted"));
    const original = el("section", undefined, "request-body");
    original.append(el("h3", "Original report"));
    if (request.location) original.append(el("p", request.location, "location"));
    original.append(el("p", request.text, "original"));
    container.append(cap, original);
    if (staff && request.review.team && request.review.handoff) {
        const assignment = el("section", undefined, "request-body");
        assignment.append(el("h3", "Assigned work"), el("p", teams[request.review.team], "location"),
            el("p", request.review.handoff, "original"));
        container.append(assignment);
    }
    if (staff) {
        const review = manualReview(request, onSave);
        const composer = updateComposer(onSend);
        container.append(assistant(request, review, composer.reply), review, composer.form);
    } else if (request.review.team) {
        container.append(el("p", "Assigned to " + teams[request.review.team], "owner"));
    }
    container.append(history(request.review.updates));
}

"use strict";

// Events at Etown - Admin Dashboard
// Tabs: Users (promote/demote), Pending Requests (approve/reject),
// Upcoming Events (edit).

(function () {
    const state = {
        me: null,
        events: []
    };

    let editModal = null;
    let alertTimer = null;

    window.addEventListener("load", init);

    /* ---------- Setup ---------- */

    async function init() {
        loadNavbar();

        // Only admins may see this page
        try {
            const response = await fetch("/api/me");

            if (!response.ok) {
                window.location.href = "login.html";
                return;
            }

            const data = await response.json();

            if (!data.user || data.user.role !== "admin") {
                window.location.href = "index.html";
                return;
            }

            state.me = data.user;
        } catch (error) {
            console.error("Admin check failed:", error);
            window.location.href = "index.html";
            return;
        }

        document.getElementById("adminMain").classList.remove("d-none");

        editModal = new bootstrap.Modal(
            document.getElementById("editEventModal")
        );

        document.getElementById("editEventForm")
            .addEventListener("submit", saveEdit);
        document.getElementById("eventFilter")
            .addEventListener("input", renderEvents);

        // Refresh a tab's data whenever it is opened
        document.getElementById("users-tab")
            .addEventListener("shown.bs.tab", loadUsers);
        document.getElementById("pending-tab")
            .addEventListener("shown.bs.tab", loadPending);
        document.getElementById("events-tab")
            .addEventListener("shown.bs.tab", loadEvents);

        loadUsers();
        loadPending();
        loadEvents();
    }

    function loadNavbar() {
        fetch("navbar.html")
            .then(function (response) { return response.text(); })
            .then(function (html) {
                document.getElementById("navbar").innerHTML = html;

                const searchInput = document.querySelector(
                    "#navbar .search-bar input"
                );

                if (searchInput) {
                    searchInput.addEventListener("keydown", function (event) {
                        if (event.key === "Enter") {
                            window.location.href = "events.html?search=" +
                                encodeURIComponent(searchInput.value.trim());
                        }
                    });
                }
            })
            .catch(function (error) {
                console.error("Unable to load navbar:", error);
            });
    }

    /* ---------- Helpers ---------- */

    // Create an element. Text is always set with textContent so
    // user-submitted text can never inject HTML.
    function el(tag, className, text) {
        const node = document.createElement(tag);

        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = text;

        return node;
    }

    async function api(url, options) {
        const response = await fetch(
            url,
            Object.assign({ credentials: "same-origin" }, options)
        );

        let data = null;

        try {
            data = await response.json();
        } catch (error) {
            // Response had no JSON body
        }

        if (response.status === 401) {
            window.location.href = "login.html";
            throw new Error("Login required");
        }

        if (!response.ok) {
            throw new Error((data && data.error) || "Request failed");
        }

        return data;
    }

    function sendJSON(url, method, body) {
        return api(url, {
            method: method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
    }

    function showAlert(message, type) {
        const box = document.getElementById("adminAlert");

        box.className = "alert alert-" + type;
        box.textContent = message;

        clearTimeout(alertTimer);
        alertTimer = setTimeout(function () {
            box.className = "alert d-none";
        }, 5000);
    }

    function formatDateTime(iso) {
        const date = new Date(iso);

        if (isNaN(date.getTime())) return "Unknown date";

        return date.toLocaleString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });
    }

    function formatRange(startIso, endIso) {
        const start = new Date(startIso);
        const end = endIso ? new Date(endIso) : null;
        let text = formatDateTime(startIso);

        if (end && !isNaN(end.getTime())) {
            if (start.toDateString() === end.toDateString()) {
                text += " - " + end.toLocaleTimeString("en-US", {
                    hour: "numeric",
                    minute: "2-digit"
                });
            } else {
                text += " - " + formatDateTime(endIso);
            }
        }

        return text;
    }

    function formatJoined(value) {
        const date = new Date(value);

        if (isNaN(date.getTime())) return "";

        return date.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric"
        });
    }

    // ISO string -> value for <input type="datetime-local"> (local time)
    function toLocalInput(iso) {
        const date = new Date(iso);

        if (isNaN(date.getTime())) return "";

        function pad(n) { return String(n).padStart(2, "0"); }

        return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" +
            pad(date.getDate()) + "T" + pad(date.getHours()) + ":" +
            pad(date.getMinutes());
    }

    function emptyRow(tbody, columns, message) {
        tbody.innerHTML = "";

        const row = el("tr");
        const cell = el("td", "empty-cell", message);

        cell.colSpan = columns;
        row.appendChild(cell);
        tbody.appendChild(row);
    }

    /* ---------- Tab 1: Users ---------- */

    async function loadUsers() {
        const tbody = document.getElementById("usersBody");
        const summary = document.getElementById("usersSummary");

        try {
            const users = await api("/api/admin/users");
            const adminCount = users.filter(function (u) {
                return u.role === "admin";
            }).length;

            summary.textContent = users.length + " registered user" +
                (users.length === 1 ? "" : "s") + " (" + adminCount +
                " admin" + (adminCount === 1 ? "" : "s") + ")";

            tbody.innerHTML = "";

            if (users.length === 0) {
                emptyRow(tbody, 5, "No users found.");
                return;
            }

            users.forEach(function (user) {
                tbody.appendChild(buildUserRow(user));
            });
        } catch (error) {
            console.error("Error loading users:", error);
            summary.textContent = "Unable to load users.";
            emptyRow(tbody, 5, error.message);
        }
    }

    function buildUserRow(user) {
        const row = el("tr");
        const isSelf = user.id === state.me.id;
        const isAdmin = user.role === "admin";

        row.appendChild(el("td", "fw-semibold", user.name || "(no name)"));
        row.appendChild(el("td", "", user.email));

        const roleCell = el("td");
        roleCell.appendChild(
            el("span", "role-badge " + (isAdmin ? "role-admin" : "role-user"),
                isAdmin ? "Admin" : "User")
        );
        row.appendChild(roleCell);

        row.appendChild(el("td", "text-muted", formatJoined(user.created_at)));

        const actionCell = el("td", "text-end");

        if (isSelf) {
            actionCell.appendChild(el("span", "text-muted small", "You"));
        } else {
            const button = el(
                "button",
                "btn btn-sm " + (isAdmin ? "btn-outline-danger" : "btn-primary"),
                isAdmin ? "Remove Admin" : "Make Admin"
            );

            button.type = "button";
            button.addEventListener("click", function () {
                changeRole(user, isAdmin ? "user" : "admin", button);
            });

            actionCell.appendChild(button);
        }

        row.appendChild(actionCell);
        return row;
    }

    async function changeRole(user, newRole, button) {
        const label = user.name || user.email;
        const question = newRole === "admin"
            ? "Make " + label + " an admin?"
            : "Remove admin access from " + label + "?";

        if (!window.confirm(question)) return;

        button.disabled = true;

        try {
            await sendJSON(
                "/api/admin/users/" + user.id + "/role", "PATCH",
                { role: newRole }
            );

            showAlert(
                label + (newRole === "admin"
                    ? " is now an admin."
                    : " is no longer an admin."),
                "success"
            );
        } catch (error) {
            showAlert(error.message, "danger");
        }

        loadUsers();
    }

    /* ---------- Tab 2: Pending Requests ---------- */

    async function loadPending() {
        const list = document.getElementById("pendingList");
        const summary = document.getElementById("pendingSummary");
        const badge = document.getElementById("pendingBadge");

        try {
            const events = await api("/api/admin/events?status=pending");

            badge.textContent = events.length;
            badge.classList.toggle("d-none", events.length === 0);

            summary.textContent = events.length === 0
                ? "No requests are waiting for approval."
                : events.length + " request" +
                (events.length === 1 ? " is" : "s are") +
                " waiting for approval.";

            list.innerHTML = "";

            events.forEach(function (event) {
                list.appendChild(buildRequestCard(event));
            });
        } catch (error) {
            console.error("Error loading requests:", error);
            summary.textContent = "Unable to load requests: " + error.message;
        }
    }

    function buildRequestCard(event) {
        const card = el("article", "request-card");

        const top = el("div", "request-top");
        top.appendChild(el("h3", "request-title", event.title));
        top.appendChild(el("span", "category-pill", event.category || "Uncategorized"));
        card.appendChild(top);

        card.appendChild(
            el("p", "request-meta", formatRange(event.start_time, event.end_time))
        );
        card.appendChild(
            el("p", "request-meta", event.location || "Location not specified")
        );

        if (event.description) {
            card.appendChild(el("p", "request-desc", event.description));
        }

        const submitter = event.submitted_by_name
            ? event.submitted_by_name + " (" + event.submitted_by_email + ")"
            : (event.submitted_by_email || "Unknown user");

        card.appendChild(el("p", "request-submitter", "Submitted by " + submitter));

        const actions = el("div", "request-actions");

        const approve = el("button", "btn btn-success btn-sm", "Approve");
        const reject = el("button", "btn btn-outline-danger btn-sm", "Reject");

        approve.type = "button";
        reject.type = "button";

        approve.addEventListener("click", function () {
            reviewEvent(event, "approved", [approve, reject]);
        });
        reject.addEventListener("click", function () {
            reviewEvent(event, "rejected", [approve, reject]);
        });

        actions.appendChild(approve);
        actions.appendChild(reject);
        card.appendChild(actions);

        return card;
    }

    async function reviewEvent(event, status, buttons) {
        buttons.forEach(function (b) { b.disabled = true; });

        try {
            await sendJSON(
                "/api/admin/events/" + event.id + "/status", "PATCH",
                { status: status }
            );

            showAlert(
                "\"" + event.title + "\" was " + status + ".",
                status === "approved" ? "success" : "secondary"
            );
        } catch (error) {
            showAlert(error.message, "danger");
        }

        loadPending();
        loadEvents();
    }

    /* ---------- Tab 3: Upcoming Events ---------- */

    async function loadEvents() {
        const summary = document.getElementById("eventsSummary");

        try {
            state.events = await api(
                "/api/admin/events?status=approved&upcoming=true"
            );
            renderEvents();
        } catch (error) {
            console.error("Error loading events:", error);
            summary.textContent = "Unable to load events.";
            emptyRow(document.getElementById("eventsBody"), 5, error.message);
        }
    }

    function renderEvents() {
        const tbody = document.getElementById("eventsBody");
        const summary = document.getElementById("eventsSummary");
        const filter = document.getElementById("eventFilter")
            .value.toLowerCase().trim();

        const shown = state.events.filter(function (event) {
            if (!filter) return true;

            return [event.title, event.location, event.category, event.description]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(filter);
        });

        summary.textContent = "Showing " + shown.length + " of " +
            state.events.length + " upcoming events";

        tbody.innerHTML = "";

        if (shown.length === 0) {
            emptyRow(tbody, 5, "No matching events.");
            return;
        }

        shown.forEach(function (event) {
            tbody.appendChild(buildEventRow(event));
        });
    }

    function buildEventRow(event) {
        const row = el("tr");

        const titleCell = el("td", "fw-semibold", event.title);

        if (event.admin_edited) {
            titleCell.appendChild(el("span", "edited-tag", "Edited"));
        }

        row.appendChild(titleCell);
        row.appendChild(el("td", "", formatRange(event.start_time, event.end_time)));
        row.appendChild(el("td", "", event.location || "-"));

        const categoryCell = el("td");
        categoryCell.appendChild(
            el("span", "category-pill", event.category || "Uncategorized")
        );
        row.appendChild(categoryCell);

        const actionCell = el("td", "text-end");
        const edit = el("button", "btn btn-sm btn-outline-primary", "Edit");

        edit.type = "button";
        edit.addEventListener("click", function () { openEdit(event); });

        actionCell.appendChild(edit);
        row.appendChild(actionCell);

        return row;
    }

    /* ---------- Edit modal ---------- */

    function openEdit(event) {
        document.getElementById("editId").value = event.id;
        document.getElementById("editTitle").value = event.title || "";
        document.getElementById("editDescription").value = event.description || "";
        document.getElementById("editStart").value = toLocalInput(event.start_time);
        document.getElementById("editEnd").value =
            event.end_time ? toLocalInput(event.end_time) : "";
        document.getElementById("editLocation").value = event.location || "";

        // Make sure the event's current category is selectable
        const select = document.getElementById("editCategory");
        const category = event.category || "";
        const known = Array.prototype.some.call(select.options, function (opt) {
            return opt.value === category || opt.text === category;
        });

        if (category && !known) {
            select.appendChild(new Option(category, category));
        }

        select.value = category;

        document.getElementById("editNote").textContent = event.source
            ? "This event is imported from a campus feed. Your changes will be kept when the feed syncs."
            : "";

        document.getElementById("editError").classList.add("d-none");
        editModal.show();
    }

    async function saveEdit(submitEvent) {
        submitEvent.preventDefault();

        const errorBox = document.getElementById("editError");
        const saveBtn = document.getElementById("editSaveBtn");
        const id = document.getElementById("editId").value;

        const title = document.getElementById("editTitle").value.trim();
        const startValue = document.getElementById("editStart").value;
        const endValue = document.getElementById("editEnd").value;
        const category = document.getElementById("editCategory").value;

        function fail(message) {
            errorBox.textContent = message;
            errorBox.classList.remove("d-none");
        }

        errorBox.classList.add("d-none");

        if (!title || !startValue || !category) {
            fail("Title, start time, and category are required.");
            return;
        }

        const start = new Date(startValue);
        const end = endValue ? new Date(endValue) : null;

        if (end && end <= start) {
            fail("End time must be after the start time.");
            return;
        }

        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";

        try {
            // Convert to ISO here so the browser's timezone is used
            await sendJSON("/api/admin/events/" + id, "PATCH", {
                title: title,
                description: document.getElementById("editDescription").value,
                start_time: start.toISOString(),
                end_time: end ? end.toISOString() : null,
                location: document.getElementById("editLocation").value,
                category: category
            });

            editModal.hide();
            showAlert("\"" + title + "\" was updated.", "success");
            loadEvents();
        } catch (error) {
            fail(error.message);
        } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = "Save Changes";
        }
    }
})();
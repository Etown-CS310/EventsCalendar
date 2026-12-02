// 
// 
// 

(function () {
    let calendarElm;

    const CATEGORY_COLORS = {
        "OSA Activities": "#1565c0",
        "Weekender": "#8e24aa",
        "Lectures": "#ef6c00",
        "Traditions": "#c62828",
        "Athletics": "#2e7d32",
        "Arts & Culture": "#ef46deff"
    };

    window.addEventListener("load", init);

    function init() {
        $("#navbar").load("navbar.html");
        calendarElm = document.getElementById("calendar");

        //Card close listeners
        document.getElementById("eventCardClose").addEventListener("click", closeEventCard);
        document.getElementById("createEventForm").addEventListener("submit", saveEvent);

        document.addEventListener("click", function (e) {
            let card = document.getElementById("eventCard");
            if (!card.contains(e.target)) {
                closeEventCard();
            }
        });

        document.getElementById("createEventBtn").addEventListener("click", function () {
            const modal = new bootstrap.Modal(
                document.getElementById("createEventModal")
            );
            modal.show();
        });

        fetch("/api/events")
            .then(response => {
                if (!response.ok) {
                    throw new Error("Failed to load events");
                }
                return response.json();
            })
            .then(data => {
                const events = data.map(event => ({
                    id: event.id,
                    title: event.title,
                    start: event.start_time,
                    end: event.end_time,
                    category: event.category,
                    extendedProps: {
                        time: new Date(event.start_time).toLocaleTimeString(
                            "en-US",
                            { hour: "numeric", minute: "2-digit" }
                        ),
                        description: event.description,
                        location: event.location
                    }
                }));

                applyCategoryColors(events);
                renderCalendar(events);
                renderUpcomingList(events);
                renderLegend();
            })
            .catch(error => {
                console.error("Error loading events:", error);
            });
    }

    function renderCalendar(events) {
        let calendar = new FullCalendar.Calendar(calendarElm, {
            initialView: "dayGridMonth",
            events: events,
            eventClick: showEventCard,
            eventMouseEnter: handleEventHover,
            eventMouseLeave: handleEventUnhover
        });
        calendar.render();
    }

    function applyCategoryColors(events) {
        events.forEach(function (e) {
            e.color = CATEGORY_COLORS[e.category] || "#3788d8";
        });
    }

    function renderLegend() {
        let legend = document.getElementById("legend");
        legend.innerHTML = "";

        Object.keys(CATEGORY_COLORS).forEach(function (name) {
            let row = document.createElement("div");
            row.className = "legend-item";

            let dot = document.createElement("span");
            dot.className = "legend-dot";
            dot.style.backgroundColor = CATEGORY_COLORS[name];

            let label = document.createElement("span");
            label.textContent = name;

            row.appendChild(dot);
            row.appendChild(label);
            legend.appendChild(row);
        });
    }

    // Card code
    function showEventCard(info) {
        document.getElementById("cardTitle").textContent = info.event.title;
        document.getElementById("cardDate").textContent = "Date: " + info.event.startStr;
        document.getElementById("cardTime").textContent = "Time: " + info.event.extendedProps.time;
        document.getElementById("cardDesc").textContent = "Description: " + info.event.extendedProps.description;

        let picEl = document.getElementById("cardPic");
        if (info.event.extendedProps.picture) {
            picEl.src = info.event.extendedProps.picture;
            picEl.style.display = "block";
        } else {
            picEl.style.display = "none";
        }

        let card = document.getElementById("eventCard");
        let cardWidth = 280;
        let clickX = info.jsEvent.pageX;
        let clickY = info.jsEvent.pageY;

        // flip to the left side if it would run off the right edge of the screen
        if (clickX + cardWidth > window.innerWidth) {
            card.style.left = (clickX - cardWidth) + "px";
        } else {
            card.style.left = clickX + "px";
        }
        card.style.top = clickY + "px";

        card.style.display = "block";

        // stop this same click from immediately triggering the document listener below
        info.jsEvent.stopPropagation();
    }

    function closeEventCard() {
        document.getElementById("eventCard").style.display = "none";
    }

    //Hover functions
    function handleEventHover(info) {
        info.el.classList.add("event-hover");
    }

    function handleEventUnhover(info) {
        info.el.classList.remove("event-hover");
    }

    function renderUpcomingList(events) {
        let list = document.getElementById("upcomingList");
        list.innerHTML = "";

        let today = getTodayString();
        let upcoming = events
            .filter(function (e) { return e.start.slice(0, 10) >= today; })
            .sort(function (a, b) { return a.start.localeCompare(b.start); })
            .slice(0, 10);

        if (upcoming.length === 0) {
            list.textContent = "No upcoming events.";
            return;
        }

        let currentDate = "";
        upcoming.forEach(function (e) {
            let dateKey = e.start.slice(0, 10);

            // new date heading whenever the date changes
            if (dateKey !== currentDate) {
                currentDate = dateKey;
                let heading = document.createElement("div");
                heading.className = "upcoming-date";
                heading.textContent = formatHeading(dateKey);
                list.appendChild(heading);
            }

            let item = document.createElement("div");
            item.className = "upcoming-event";
            item.style.backgroundColor = e.color || "#3788d8";

            let title = document.createElement("div");
            title.className = "upcoming-event-title";
            title.textContent = e.title;

            let time = document.createElement("div");
            time.className = "upcoming-event-time";
            time.textContent = e.extendedProps.time;

            item.appendChild(title);
            item.appendChild(time);
            list.appendChild(item);
        });
    }


    function getTodayString() {
        let d = new Date();
        let month = String(d.getMonth() + 1).padStart(2, "0");
        let day = String(d.getDate()).padStart(2, "0");
        return d.getFullYear() + "-" + month + "-" + day;
    }

    function formatHeading(dateKey) {
        // adding T00:00:00 keeps the date in local time instead of shifting a day
        return new Date(dateKey + "T00:00:00").toLocaleDateString("en-US", {
            weekday: "short", month: "long", day: "numeric"
        });
    }
    async function saveEvent(e) {
        e.preventDefault();

        const eventData = {
            title: document.getElementById("eventTitle").value,
            description: document.getElementById("eventDescription").value,
            start_time: document.getElementById("eventStart").value,
            end_time: document.getElementById("eventEnd").value,
            location: document.getElementById("eventLocation").value,
            category: document.getElementById("eventCategory").value
        };

        try {
            const response = await fetch("/api/events", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(eventData)
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || "Failed to save event");
            }

            const result = await response.json();
            alert(result.message || "Event submitted!");

            bootstrap.Modal.getInstance(
                document.getElementById("createEventModal")
            ).hide();

            document.getElementById("createEventForm").reset();

            window.location.reload();

        } catch (error) {
            console.error("Error saving event:", error);
            alert("Error saving event: " + error.message);
        }
    }
})();
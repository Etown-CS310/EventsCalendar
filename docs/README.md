# Events at Etown

## Description

Events at Etown is a website designed to be the central
location for events happening on Elizabethtown College's
campus. The goal is to make it easier for students, staff,
and faculty to find campus events, including their dates,
times, and locations.

The website allows users to browse upcoming events,
search for specific events, view events on an interactive
calendar, and submit new events for approval.

## Technologies Used

- HTML, CSS, and JavaScript
- Bootstrap 5
- jQuery
- Node.js
- Express.js
- SQLite
- MySQL (cloud deployment support)
- FullCalendar
- Cheerio
- Node-ical
- bcryptjs
- Express-session

## Run Locally

### Prerequisites

- Node.js 22 or compatible version
- npm
- Git
- Internet connection for calendar synchronization

### Installation

1. Clone the repository:

   git clone https://github.com/Etown-CS310/EventsCalendar.git

2. Navigate to the project folder:

   cd EventsCalendar

3. Install the dependencies:

   npm install

4. Start the Express server:

   npm start

5. Open http://localhost:3000 in your browser.

The Express server must remain running for the website
to retrieve, create, and synchronize events.

By default, the application uses the local events.db
SQLite database.

## Summary of Implemented Features

### Homepage

- Displays upcoming events retrieved from the database.
- Event cards include names, dates, times, and locations.
- Shared navigation bar.
- Search functionality that directs users to the All Events page.

### All Events Page

- Displays approved events from the database.
- Search by event name, description, location, or category.
- Events displayed in chronological order.
- Event submission functionality for authenticated users.

### Calendar Page

- Interactive calendar using FullCalendar.
- Month navigation.
- Color-coded events based on category.
- Event details.
- Events retrieved through the Express API.

### Authentication

- User registration and login.
- Password hashing using bcryptjs.
- Session-based authentication.
- Separate user and administrator roles.
- Protected administrative routes.

### Admin Dashboard

- Review submitted events.
- Approve and manage events.
- Manage users.
- Edit imported events without having those changes
  overwritten during future synchronization.

### Automated Calendar Synchronization

The application imports events from five sources:

| Source | Event Type |
| --- | --- |
| Campus Connections | Arts and cultural events |
| Etown Athletics | Athletic events |
| Academic Calendar | Academic dates and deadlines |
| Etown Involve | Student organizations and campus activities |
| Discover Elizabethtown | Local community events |

Synchronization runs automatically when the server starts
and every hour afterward.

The application uses ICS calendar feeds, an external event
API, and web scraping to retrieve events.

Each imported event is identified by its source and source
event ID. Existing events are updated instead of duplicated.
Imported events are automatically approved.

Administratively edited events are protected from automatic
synchronization updates.

During local testing, 506 events were successfully imported
from the five external sources.

## Database Design

The database contains three tables:

### roles

- role_id (Primary Key)
- role_name

### users

- id (Primary Key)
- name
- email
- password_hash
- role_id (Foreign Key)
- created_at

### events

- id (Primary Key)
- title
- description
- start_time
- end_time
- location
- category
- status
- created_by (Foreign Key)
- reviewed_by (Foreign Key)
- reviewed_at
- admin_edited
- source
- source_event_id
- last_synced

### Relationships

- One role can be assigned to multiple users.
- One user can create multiple events.
- One administrator can review multiple events.
- The combination of source and source_event_id is unique.

## API Documentation

### GET /api/events

Returns all approved events in chronological order.

Parameters: None

Response: JSON array of event objects.

Status codes:

- 200: Events retrieved successfully.
- 500: Database or server error.

### POST /api/events

Creates a new event. Authentication is required.

Request body example:

    {
        "title": "Campus Event",
        "description": "Example event description",
        "start_time": "2027-02-01T15:00:00-05:00",
        "end_time": "2027-02-01T16:00:00-05:00",
        "location": "Brossman Commons",
        "category": "Student Activities"
    }

Required parameters:

- title
- start_time
- category

Optional parameters:

- description
- end_time
- location

Response example:

    {
        "message": "Event submitted! It will appear once an admin approves it.",
        "id": 1,
        "status": "pending"
    }

Events created by administrators are automatically approved.
Events submitted by regular users require administrator approval.

Status codes:

- 201: Event created successfully.
- 400: Missing or invalid parameters.
- 500: Database or server error.

Unauthenticated requests are rejected.

## Project Files

- server.js: Express server and event API.
- db.js: Database connections and initialization.
- syncEvents.js: Athletics and cultural event imports.
- syncAcademic.js: Academic calendar imports.
- syncInvolve.js: Etown Involve event imports.
- syncCommunity.js: Community event imports.
- syncAll.js: Centralized calendar synchronization.
- processes/api/: Authentication and administrative APIs.
- processes/calendarJS/: Calendar and admin dashboard logic.
- css/: Website styling.
- setup.sql: MySQL database schema.
- app.yaml: Google App Engine configuration.

## Google Cloud Deployment

The cloud-deployment branch includes preliminary support
for Google App Engine and Google Cloud SQL using MySQL.

The following environment variables configure the
cloud database connection:

| Variable | Description |
| --- | --- |
| DB_NAME | MySQL database name |
| DB_USER | MySQL database username |
| DB_PASSWORD | MySQL database password |
| DB_HOST | Database host for TCP connections |
| INSTANCE_CONNECTION_NAME | Cloud SQL instance connection name |
| SESSION_SECRET | Express session secret |
| PORT | Server port |

Database credentials should not be committed to GitHub.

The setup.sql file creates the database tables and
populates the user and administrator roles. External
events are populated through automatic synchronization.

Cloud deployment and MySQL integration testing are pending.

## Known Limitations

- Some academic events may display incorrect times due
  to time zone handling.
- Some recurring community events are not fully expanded
  into individual occurrences.
- External calendar availability depends on the original
  event providers.
- Cloud SQL compatibility requires integration testing.

## Screenshots

### Calendar

![Calendar View](calendar_view.png)

### Events Page

![Events Page](events_page.png)

### Login Page

![Login Page](login_page.png)

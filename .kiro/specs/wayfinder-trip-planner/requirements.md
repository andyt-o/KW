# Requirements: Wayfinder Group Trip Planner

Status: draft 10. Draft 10 adds section 24.24 (schema changes before the first production deploy) and section 24.25 (localization), supersedes 14.4 in part, and resolves 16.4. Draft 6 adds section 24.22 (permissions by area and MVP scope) and marks superseded lines in 24.3, 24.4, and 24.6. Draft 5 adds section 24.21 (public maps, comments, and access requests) and amends 24.17 (roles and voting). Draft 4 (section 24) records account, guest, permission, quota, and log decisions and supersedes 3.8 and the conflicting parts of 12.7 and 12.9. Sections 24.16 to 24.20 supersede the guest, role, attribution, and deletion parts of 24.3, 24.4, and 24.12. Draft 3 added differentiating features (sections 18 to 20) and notifications (section 21). Items marked "Open question" need a decision before design starts.

## 1. Purpose

Wayfinder is a group trip-planning application. A group of people plans a trip together: they share a plan, add places and dates to it, compare transport and commute options, and see promotions connected to the places they are considering. Several users edit the same plan at the same time.

In a later phase, an LLM-backed HTTP endpoint will search for local places and transport options and assess them for the group.

## 2. Glossary

- Trip: a shared plan owned by one user and edited by the members of its group.
- Group: the set of users who have access to a trip, with a role for each.
- Plan: the collaborative document for a trip. It is a rich-text document with an annotation layer on top (section 5).
- Annotation: a visual item placed on the plan, such as a pin, note, icon, sticker, image, or text label. Stops are pin annotations.
- Stop: a place in the plan, with an optional date and time.
- Place: a location from a map provider or from user input, with coordinates.
- Route option: a travel or commute option between two stops, with mode, duration, and distance.
- Promotion: an offer linked to a place (section 8).
- Backend: the NestJS service in `services/backend/`. It is the only caller of map providers.
- Client: the Svelte web app in `apps/web/`.

## 3. Accounts and groups

- 3.1 Users sign up with an email address and a password. Passwords are stored as salted scrypt hashes.
- 3.2 Users sign in and sign out. Sessions expire after a defined period (value to be set).
- 3.3 A user creates a trip. The creator becomes its owner.
- 3.4 The owner invites other users to a trip. An invitation is accepted by signing in with the invited address.
- 3.5 Each group member has one role: owner, editor, or viewer.
  - Owners manage members, the trip, and deletion.
  - Editors change the plan.
  - Viewers read the plan and cannot change it.
- 3.6 An owner can remove a member or change a member's role. Removal takes effect on the member's next request.
- 3.7 Profiles (registered users):
  - A registered user has a profile with a display name and a profile icon.
  - The profile icon is picked from a default icon set. The full icon catalog is to be imported later; the set is a list the client reads, not hardcoded art.
  - Users can change their icon at any time. Other members see the icon wherever the user appears (plan presence, cursors, comments, votes).
- 3.8 Guest accounts: superseded by section 24.3. A guest is a lightweight account with a random username and an optional password. Guests can join by invitation and can propose changes, but they cannot edit the plan directly.
## 4. Shared plan (collaboration)

- 4.1 Members edit the same plan at the same time. Changes from all members converge without a manual merge.
- 4.2 A member sees other members' edits within a few seconds while connected.
- 4.3 A member sees other members' cursors and presence, with a name label.
- 4.4 The plan is stored on the backend so that a member who reconnects receives the current state.
- 4.5 Viewers receive live updates but cannot send changes. The backend rejects their edits.
- 4.6 Offline editing (decided):
  - The client keeps a local copy of the plan and lets the member edit while offline.
  - On reconnect, local changes sync to the server as a diff against the current server version, in the way a version control merge works.
  - If the server copy changed heavily while the member was offline, the member gets a merge view to resolve the conflicting parts.
  - The exact threshold for "changed heavily" is to be set during design.

## 5. Plan model and annotations (decided)

- 5.1 The plan is a rich-text document. Members can format text (headings, bold, italic, lists, and similar) using ProseMirror.
- 5.2 Members add annotations on top of the document. Annotation types are:
  - pin
  - note (post-it style)
  - icon
  - sticker
  - image
  - text label
- 5.3 An annotation has a position on the plan. It can also link to a place and, for stops, to a date and optional start time.
- 5.4 An editor adds a stop by creating a pin annotation with a name, a place, an optional date, and an optional start time.
- 5.5 Stops with a date appear in date order in a day view. Stops without a date appear in an "unscheduled" list.
- 5.6 An editor moves, reorders, or removes an annotation. Changes sync to all members.
- 5.7 Members can see the plan's stops as markers on the map (section 6).
- 5.8 Open question: confirm that the phrase "plan and date" in the original brief means a plan with dated stops, as drafted here.

## 6. Maps and places

- 6.1 The client shows a map of the trip's stops as markers, on the MapLibre GL JS renderer.
- 6.2 A member searches for an address or place name. The backend geocodes it through a configured provider and returns candidates.
- 6.3 A member selects a candidate to add it as a place on a stop.
- 6.4 Map tiles and geocoding use the providers configured in `.env`. The backend never returns provider keys to a client, except where a key is intentionally browser-safe (Mapbox public token) and the decision is recorded.
- 6.5 Coordinates stored for a place match the precision of the provider result. Coordinates sent to the backend from a client are rounded to a defined precision (value to be set).

## 7. Travel and commute options

- 7.1 A member requests route options between two stops. The backend returns options for each mode, with duration and distance.
- 7.2 Supported modes (decided): walking, vehicle, bus, train, and plane. More modes (for example bicycle) can be added later without changing the data model.
- 7.3 Route options are shown on the map as overlays and in a list.
- 7.4 Members can mark a route option as preferred. The preference syncs to all members.
- 7.5 Route results come from a configured routing provider through the backend adapter.
- 7.6 Open question: which providers cover bus, train, and plane for the target regions? Plane routes are likely not a routing-provider job and may need a different data source. Provider coverage is listed in `docs/api_list.md`.

## 8. Promotions

- 8.1 A place can have zero or more promotions linked to it.
- 8.2 A member sees active promotions for places in the plan.
- 8.3 Promotions are shown with their validity dates and source.
- 8.4 Promotion sources (decided). A promotion can come from:
  - external APIs
  - a user feed, where members submit promotions
  - LLM web search (only after the future endpoint in section 9 exists)
- 8.5 Each promotion records which source produced it. Promotions from LLM web search carry the source URLs (see 9.4).
- 8.6 Open question: how are user-feed promotions reviewed before other members see them? Options are no review, owner approval, or automatic checks. This decision affects the data model and the privacy scope.

## 9. Future LLM assessment endpoint

Out of scope for the first release. Recorded here so the design leaves room for it.

- 9.1 A future HTTP endpoint accepts a query about a destination and returns an assessment of local places, transport options, and promotions.
- 9.2 The endpoint is served through the backend. The backend calls the Python service in `services/ai/`, which runs web search and the LLM. Clients never call the Python service directly.
- 9.3 The endpoint has its own rate limit and a cost cap (values to be set).
- 9.4 Results carry their sources.

## 10. Rate limiting

- 10.1 The backend limits requests per IP address and per signed-in user.
- 10.2 Limits differ by endpoint group: authentication, reads, writes, geocoding and routing, and the future LLM endpoint. Values to be set per group.
- 10.3 When a limit is exceeded, the backend returns HTTP 429 with a `Retry-After` header and the standard error shape.
- 10.4 Provider calls made on a user's behalf are counted against the user's limit, so one user cannot exhaust the shared provider quota.
- 10.5 Limit values are configuration, not code.

## 11. Terms of service

- 11.1 Sign-up requires the user to accept the current terms of service. The acceptance is recorded with the terms version and time.
- 11.2 If the terms change, a signed-in user must accept the new version before continuing.
- 11.3 The terms are published at a stable URL in the app.
- 11.4 Terms text is written and reviewed by a person before release. This spec does not supply legal wording.

## 12. Privacy and data collection

Data is collected only for three purposes: letting users review locations and transport options, letting users share their plans, and administering subscriptions and payments. No other collection is allowed.

- 12.1 The product collects these data, and only these:
  - account data needed to sign in (email, password hash)
  - trip, group, plan, annotation, and stop content that members create
  - location search queries and route requests, needed to return results
  - members' choices on places and route options (preferences, shares)
  - Stripe customer and subscription identifiers and subscription status, needed to administer paid accounts; payment card details remain with Stripe
- 12.2 The product does not collect device location in the background. A member's location is requested only after an action that needs it, with an explanation shown first.
- 12.3 Coordinates from a member's device are rounded before being sent or stored, to the precision in 6.5.
- 12.4 Analytics and tracking tools are not included unless this section is changed and reviewed.
- 12.5 A member can export their data and delete their account. Deletion removes the member's personal data and removes them from groups. Shared plans are handled as defined in 12.7.
- 12.6 Logs never contain passwords, tokens, provider keys, or coordinates linked to a user identity.
- 12.7 Account deletion and shared plans (decided):
  - If the user is the sole owner of a trip, the trip is deleted with the account.
  - If the user owns a trip that has other members, the account deletion flow requires the user to choose one option before deletion continues:
    - delete the trip for all members, or
    - transfer ownership to another member.
  - The account is not deleted until one of these choices is complete.
- 12.8 Retention periods for each data type are to be set before release.
- 12.9 Open question: what happens to the content a deleted member wrote in a trip that is transferred or kept (for example, whether their name stays on their annotations or is anonymized)?

## 13. Security

- 13.1 Provider keys come from environment variables. They are never committed.
- 13.2 Vietmap keys are used only by the backend.
- 13.3 Every endpoint that reads or changes a trip checks the caller's role.
- 13.4 All client-server traffic uses HTTPS.
- 13.5 Input is validated at the backend boundary.

## 14. Development and test

- 14.1 Development and unit tests run on SQLite.
- 14.2 Spatial queries and any test that depends on PostGIS run on PostgreSQL. SQLite does not support them.
- 14.3 Production uses PostgreSQL with PostGIS, hosted on Neon.
- 14.4 [Superseded in part by 24.24.1 and 24.24.3: until the first production deploy, schema files are edited in place. Numbered migrations start at that deploy.] Schema changes are numbered SQL migrations in `databases/postgres/`.

## 15. Platforms (decided)

- 15.1 The first release is the Svelte web client.
- 15.2 Release order after the web client:
  - Phase 2: Android client.
  - Phase 3: iOS client.
- 15.3 The Android and iOS clients reuse the same backend API and contracts. Their work starts after the web client is deployed.

## 16. Non-functional targets

These values are placeholders until they are measured.

- 16.1 A page of the plan loads within a target time (value to be set).
- 16.2 Edits reach other connected members within a target time (value to be set).
- 16.3 The interface meets WCAG 2.2 AA for the web client (to be confirmed).
- 16.4 [Resolved by 24.25 (draft 10): 13 locales.] User-facing text is localized through a message catalog. The first language is to be decided.

## 17. Out of scope for the first release

- Payments and bookings.
- The LLM assessment endpoint (section 9).
- Native iOS and Android clients (phases 2 and 3 in 15.2).
- Real-time transit schedules, unless a provider covers the target region (see 7.6).

## 18. Differentiating features

Priority tiers: A is planned for the first release. B follows the first release. C is possible later. Tiers can change after review.

### 18.1 Offline map packs (tier A)

- 18.1.1 An owner or editor can download the map area for a trip as a PMTiles pack for offline viewing.
- 18.1.2 The app shows the pack size before download. Downloads wait for Wi-Fi by default (setting to be confirmed).
- 18.1.3 A pack contains only tiles that the configured provider's terms allow to be cached. Each provider is checked before its tiles are packed.
- 18.1.4 Open question: which provider terms allow offline caching, and what is the largest pack size to allow?

### 18.2 Group voting (tier A)

- 18.2.1 Members vote on stops, places, and route options. A vote is a yes or no on each option.
- 18.2.2 The plan shows the vote count for each option.
- 18.2.3 A vote is a member preference under 12.1, and it is removed when the member is removed from the group.
- 18.2.4 Open question: are votes visible by name or anonymous? Can an owner set a closing date?

### 18.3 Plan history (tier A)

- 18.3.1 The plan keeps each saved version with its author and the time of the change.
- 18.3.2 Editors and owners can view the history and restore an earlier version. A restore is a new change, so no history is lost.
- 18.3.3 History follows the retention period in 12.8.
- 18.3.4 Open question: is history visible to viewers, and how long is it kept?

### 18.4 Midpoint meetup (tier B, needs a privacy update first)

- 18.4.1 A member can opt in to share a starting area. The area is rounded to the precision in 6.5.
- 18.4.2 The backend uses the starting areas to suggest meeting places that are reasonable for the group, using route durations from 7.1.
- 18.4.3 Starting areas are used only for that calculation. They are not stored or logged after the suggestion is returned.
- 18.4.4 Section 12.1 must add this data before the feature is built.
- 18.4.5 Open question: should the suggestion result be stored with the trip?

### 18.5 Opening-hours checks (tier B)

- 18.5.1 A dated stop that falls outside its venue's opening hours shows a warning.
- 18.5.2 Hours come from OpenStreetMap `opening_hours` data where present.
- 18.5.3 When hours are missing, the app shows "hours unknown". It does not show a warning.

### 18.6 Connection checks (tier B)

- 18.6.1 The app warns when two consecutive dated stops on the same day cannot be reached in the time between them.
- 18.6.2 Durations come from the route options in 7.1.

### 18.7 Calendar export (tier B)

- 18.7.1 A member can export the dated stops of a trip as an ICS file.

### 18.8 Read-only share links (tier B)

- 18.8.1 An owner can create a view-only link with an expiry date, and can revoke it at any time.
- 18.8.2 A viewer with a share link can read the plan but cannot edit, vote, or see member details beyond the names shown in the plan.
- 18.8.3 Open question: what is the default expiry, and do viewers see member names?

### 18.9 Print and PDF export (tier B)

- 18.9.1 A member can print or save the plan as a PDF in the current theme. Map views are included as static images.

### 18.10 Accessible routing (tier C)

- 18.10.1 Route options can be filtered for step-free access where OpenStreetMap accessibility tags exist.
- 18.10.2 A route with no accessibility data is shown as "unknown", not as inaccessible.

### 18.11 Weather by date (tier C)

- 18.11.1 Dated stops show the forecast for their date.
- 18.11.2 The weather source is chosen after a license and terms review.

### 18.12 Templates from past trips (tier C)

- 18.12.1 An owner can copy the layout and stops of a trip they own into a new trip.
- 18.12.2 Members, votes, history, and personal notes are not copied.

### 18.13 Tiebreakers and random picks (tier B)

- 18.13.1 When a vote ends in a tie, or the owner chooses to, the plan can pick the winner by a random method: coin flip, dice roll, or random pick from the tied options.
- 18.13.2 The random result is generated on the backend with a cryptographically secure random source, so a client cannot change it.
- 18.13.3 The result stores the method, the options, the time, and a seed that members can check against the outcome. Members can confirm that the result was not changed after the fact.
- 18.13.4 The same method can be used outside votes, for example to pick a restaurant or decide the order of an activity list.
- 18.13.5 Open question: should a random pick be a plan change in history, and who is allowed to trigger one?

### 18.14 Connector lines between annotations (tier B)

- 18.14.1 A member can draw a connector line between two pins or annotations on the plan map.
- 18.14.2 A connector shows the estimated travel time and distance for the mode the member chooses (walking, vehicle, bus, train, or plane), using route options from 7.1.
- 18.14.3 When the estimate is not available for a mode, the connector shows "no estimate" rather than a guessed time.
- 18.14.4 Connectors update when either pin moves, and they sync to all members like other annotations.
- 18.14.5 Open question: should a connector store its last estimate, or fetch a new one each time it is viewed?

## 19. Reviews and ratings

- 19.1 Wayfinder does not scrape review sites. Yelp, Google, and TripAdvisor terms prohibit automated retrieval of their reviews for this use. Yelp removed reviews from its free API tier, so free review access without an agreement is not available.
- 19.2 Review content can come from:
  - notes and ratings that members write in Wayfinder
  - a paid API that the project funds, after its terms are reviewed
  - open data where the license allows reuse
- 19.3 Open question: should in-app ratings be in the first release? Should a paid review API be budgeted, and which one?

## 20. AI agent integrations

- 20.1 A third-party AI agent (for example a hosted agent or chat bot) connects through the Wayfinder API, with its own account and the same rate limits as a client (section 10).
- 20.2 An agent never receives provider keys. It sees a plan only through the role its user granted it.
- 20.3 Agent access is revocable by the user at any time.
- 20.4 Open question: which agent platforms are in scope, can an agent edit plans or only read them, and does the agent run through the backend or the future LLM endpoint (section 9)?

## 21. Notifications

Notifications tell members about changes to their trips and invitations. A member chooses which channels to receive, and a notification never includes plan content beyond the trip name and the type of change.

- 21.1 Email notifications are sent through SMTP. The backend holds the SMTP settings in environment variables, and they are never committed.
- 21.2 Email notification types: invitation, role change, removal from a trip, vote closing, plan changed, and account security messages (sign-in from a new device, password change).
- 21.3 Each member can turn off each notification type, except security messages.
- 21.4 Email messages contain no plan content. They link to the trip, and the member signs in to read it.
- 21.5 Email-to-SMS is used as the SMS channel for tier B. The backend sends an email to the member's carrier gateway address, so no separate SMS provider is needed at first. Carrier gateways are unreliable and several carriers have withdrawn them, so delivery is not guaranteed. The SMS channel shows that limit to the member, and a dedicated SMS provider replaces it if delivery proves poor.
- 21.6 Email-to-SMS needs the member's phone number and carrier. Both are collected only when the member opts in to SMS, and they are deleted when the member turns SMS off or deletes the account. Each one is added to section 12.1 before the feature is built.
- 21.7 Push notifications (web push and mobile push) are tier B. Email is tier A.
- 21.8 Notifications are sent through a queue with retries, so a failed send does not block the change that caused it.
- 21.9 Email and SMS are rate-limited per member (section 10).
- 21.10 Open question: which SMTP provider, and is an unsubscribe link required in every non-security email? Which SMS provider, if SMS is approved?
- 21.11 Open question: does a push notification show the trip name on the lock screen, or is that hidden by default?

## 22. Open questions

Moved to section 25.

## 23. Earlier open questions (draft 2)

Moved to section 25. Resolved draft 2 decisions remain in their sections.

## 24. Accounts, guests, and collaboration rules (draft 4)

This section records the draft 4 decisions. It supersedes 3.8 and the conflicting parts of 12.7 and 12.9.

### 24.1 Usernames

- 24.1.1 A user can change their username once per calendar month.
- 24.1.2 Usernames are unique across all users and pass a profanity filter.
- 24.1.3 Guests receive a random username by default (for example, `quiet-otter-4821`).
- 24.1.4 A freed username returns to the public pool at once. The former holder has no grace period.

### 24.2 Profiles and visibility

- 24.2.1 Each account has a profile visibility setting: public or private. More levels may follow.
- 24.2.2 Public profiles show the username, display name, and icon to anyone on a shared map.
- 24.2.3 A private profile is masked on shared maps (streamer mode). Other members see a generated guest username in place of the real name. Profile details stay hidden.
- 24.2.4 Friends of a masked user see the real name.
- 24.2.5 A masked user keeps their member role and permissions, including the proposal queue.
- 24.2.6 Public profiles are searchable only from inside the app.

### 24.3 Guests and conversion

- 24.3.1 A guest is a lightweight account with a random username and an optional password.
- 24.3.2 Passwords are 1 to 16 characters, hashed with scrypt. No password-strength rule applies.
- 24.3.3 Login is rate-limited per username and per IP address, because short passwords are easy to guess.
- 24.3.4 There is no email recovery for guests. A guest with no email has no notifications.
- 24.3.5 A guest converts to a full account by adding a verified email. The user ID stays the same, so proposals, votes, and comments stay attached. The user can then change the username and profile.
- 24.3.6 A password guest can hold a session to the same map they joined. Setting a password does not create a separate map. Password-guest sessions count against the map's session quota.
- 24.3.7 [Superseded by 24.22.9: the cap counts only guests with canPropose or a canEdit* flag.] Each map allows up to 5 guests who can edit or vote. This cap may change after storage and backend cost estimates.
- 24.3.8 Viewers are not capped for now.
- 24.3.9 Removing a guest frees a slot. To rejoin, the guest needs a new invitation.

### 24.4 Roles and permissions

- 24.4.1 [Superseded by 24.22.4: co-owner is not a default role.] Roles are owner, co-owner, editor, and viewer. Owners can create custom permission sets.
- 24.4.2 Editors accept or decline proposals in the queue by default.
- 24.4.3 [Superseded by 24.22.1: canRemoveMembers and canModerate replace the co-owner role.] Co-owners remove members and moderate content.
- 24.4.4 [Superseded in part by 24.22.2: the right to remove content is gone. Changing a role's flags still applies.] A higher-authority user can remove any permission from the editor role, including the right to remove content.
- 24.4.5 [Superseded by 24.22.2.] A user with removal permission can remove any content, including content posted by an owner. The revision log allows recovery.
- 24.4.6 [Refined by 24.22.10: undo runs within the editing session.] Any user can withdraw their own proposal or undo their own change.
- 24.4.7 [Superseded in part by 24.22.5: guests default to proposer, and the poll rule still applies.] Guests can only propose changes. Poll options are set to open or closed to guests.

### 24.5 Invitations and links

- 24.5.1 Invite links are either single-use tickets (one person, one use) or open links.
- 24.5.2 Joining as an editor or voter needs approval from an account holder or a co-owner.
- 24.5.3 An approval request waits if no approver is online. It expires on the invite's expiry date.
- 24.5.4 A view-only link can be shared with anyone and needs no approval.
- 24.5.5 Owners can revoke any link.

### 24.6 Conflicts and ordering

- 24.6.1 [Superseded by 24.22.6: pins are REST stops, not Yjs items.] Pins are the only movable objects with a Lamport counter. The counter is stored on each pin's entry in a Yjs map.
- 24.6.2 [Superseded by 24.22.6.] When two pin changes have the same Lamport counter, the Yjs client ID decides the winner.
- 24.6.3 Text edits carry no counter. Yjs merges them directly.
- 24.6.4 Proposals carry a timestamp. Editors accept or decline each one. Accepted proposals are applied to the shared document.

### 24.7 Proposals, trash, and retention

- 24.7.1 Every removal and deletion moves the item to trash. There is no direct hard delete.
- 24.7.2 Trash has an automatic purge date that is used for cleanup. The date depends on the plan tier: 3 days on the free tier and 30 days on premium. Other tiers are to be set.
- 24.7.3 A user can empty trash at any time, either one item or everything. A manual delete is permanent.
- 24.7.4 Proposals expire on the same retention schedule as trash.

### 24.8 Notifications and urgent requests

- 24.8.1 A user can mark a mention or request as urgent, as in a chat app.
- 24.8.2 Urgent notifications are sent only when the user has enabled them.
- 24.8.3 Urgent notifications need a verified email. Guests receive none.

### 24.9 Quota and limits

- 24.9.1 Each map has a quota. It covers everything contributed to the map: users, pins, addresses, images, proposals, trash, revisions, the audit log, and the archive. The quota size comes from the plan of the map's owner. The default is 50 MiB.
- 24.9.2 Images are compressed to fit within 1024 by 1024 pixels before storage.
- 24.9.3 At 50 MiB the map rejects new uploads and offers ways to free space.
- 24.9.4 Each map has a capped capacity based on its size and plan tier. There is no separate daily quota.

### 24.10 Audit log, revisions, and archive

- 24.10.1 The audit log records significant events and snapshots, not every keystroke, to save space.
- 24.10.2 The audit log includes trash actions, and it counts against the quota.
- 24.10.3 When a user is anonymised, their username is masked in the audit log. The entries stay.
- 24.10.4 Audit log retention and compression:
  - Snapshot-level events only: membership and role changes, accepted or declined proposals, removals, trash purges, ownership transfers, and settings changes. Routine edits are not logged one by one.
  - Entries are kept in full. Compression is off by default.
  - A user can choose to compress or clear entries older than a chosen date, like a history clean-up. This is manual only.
  - Compression replaces runs of the same actor and action with one summary entry. The summary keeps the action, actor, count, first time, and last time. Individual timestamps and details are dropped. Once summarised, the detail cannot be recovered from the revision log, because that log stores content versions, not actions.
  - Summarising is rule-based, not done by an LLM. A run is consecutive entries with the same map, actor, action, and target type. Each summary is produced by code, so the same input always gives the same output, and no private map data leaves the backend.
  - Optional sliding window: summary entries older than a set age are deleted. The window cannot be shorter than the trash purge period.
  - Optional byte-level compression (gzip) may be applied to old entries that are not yet summarised. It saves less space and loses no detail.
  - Compression runs only when the user chooses it. The clean-up screen shows how much space it will recover before the user confirms.
  - Anonymised users keep their masked label in every summary (24.10.3).
- 24.10.5 Editors and above can view the audit log.
- 24.10.6 The revision log is separate from the audit log. It keeps past versions of each element. The limit is configurable: unlimited by default. Cleaning up removes the oldest versions first.
- 24.10.7 The archive is separate. A user moves items into it by hand. Archived items count against the quota.

### 24.11 Moderation and link safety

- 24.11.1 Moderation covers usernames and social reviews. Map content is moderated by the people who created it.
- 24.11.2 Public text with profanity is kept off the front page, but it stays viewable through its link.
- 24.11.3 Any link to another site, from our site or from a review, shows a warning page first. Owners cannot turn this off.

### 24.12 Anonymised deletion

- 24.12.1 When a user deletes their account, the app asks which option they want. The choice applies to the user's name on their content:
  - Keep name: the content keeps the author's name.
  - Anonymise: the content stays, and the author's name is replaced by a masked label.
- 24.12.2 If the user skips the question, the default is Anonymise.
- 24.12.3 Account deletion never removes content. Map items, polls, proposals, reviews, and chat messages stay on their maps. A user who wants content gone removes it themselves, and it then follows the trash rules (24.7).

### 24.13 Ownership transfer

- 24.13.1 When a map is transferred to a user, the transfer is queued for 7 days so the recipient can be notified.
- 24.13.2 The queue applies only when the recipient has reached their maximum number of maps.
- 24.13.3 Ownership goes first to the owner's chosen recipient. The recipient gets a pop-up asking whether they accept the map.
- 24.13.4 The next person in line receives the map only if the chosen recipient cannot accept because their storage is full. If the recipient declines, the map passes down the descendant editor list.
- 24.13.5 The recipient gets a notification in the app inbox and by email. It asks them to claim the map or pass it on.
- 24.13.6 While the recipient is considering the offer, the map exists under them as a pseudo-owner. It keeps its contents and counts against the recipient's storage.
- 24.13.7 If the recipient is last in the list and does not want the map, they can delete it. Otherwise the offer stays in their inbox for 7 days, then passes to the next person automatically.

### 24.14 Retention by data type

Retention is set per data type, not per map. The map as a whole lasts until its owner deletes it.

- 24.14.1 Map content (pins, stops, notes, text): kept while the map exists.
- 24.14.2 Plan history (Yjs updates): kept while the map exists. Old updates are folded into snapshots, which keeps the history without keeping every keystroke.
- 24.14.3 Revisions: kept for as long as the element exists, unlimited by default. Clean-up removes the oldest versions first.
- 24.14.4 Trash: an automatic purge date by plan tier (24.7.2). Users can empty trash at any time.
- 24.14.5 Proposals: expire on the trash schedule once decided or unanswered (24.7.4).
- 24.14.6 Archive: kept until the user removes an item. Counts against the quota.
- 24.14.7 Audit log: kept while the map exists, subject to compression and the optional sliding window (24.10.4).
- 24.14.8 Guest accounts: kept while the guest is on the map. A removed guest's account is deleted after trash purge.
- 24.14.9 Notification email: not kept after sending. Emails wait in a buffer queue with a fixed capacity. When the queue is full, the oldest unsent emails are dropped. Sent emails are removed from the queue at once.

### 24.15 Privacy choices

- 24.15.1 A user can turn on privacy mode. This is a single setting. Its effect is an open question (section 25).
- 24.15.2 Reviews are stored in the database for all users, whatever the privacy setting.
- 24.15.3 A user can delete all of their reviews from the privacy settings.

### 24.16 Identity model (supersedes 24.3 where they conflict)

- 24.16.1 Every identity is a `users` row. A guest is a user with no email. An account has an email.
- 24.16.2 A guest joins by invitation and receives a user ID. The invitation adds them to the map, and nothing more.
- 24.16.3 A guest is named `Guest N` on the map, where N is the lowest number not in use on that map. The name is unique per map. Names may repeat across maps.
- 24.16.4 A guest may set a password on their membership. The password belongs to that map only. It lets them return to the same membership without a new invitation.
- 24.16.5 The owner removes a guest by ending the membership, which also removes its password. To return, the guest needs a new invitation.
- 24.16.6 Guests never hold an account session. Return access is a separate map access token, counted against the map session quota.
- 24.16.7 Converting a guest adds an email and a username to the same user row. The membership and its role stay the same.
- 24.16.8 Viewers need no name or status visible to others. A viewer may vote in an open poll only when the poll allows it.

### 24.17 Authority and roles

- 24.17.1 Each member has one role, a row in `map_roles`. Owners create and edit roles per map.
- 24.17.2 `map_members` holds the user and the role. No other table stores authority.
- 24.17.3 Removing a permission from the editor role changes all editors at once, and it can remove their right to delete content.
- 24.17.4 Every member can vote. There is no vote permission on a role.
- 24.17.5 A poll option may be restricted to named roles. An option with no restriction is open to every member. This is the only role-specific voting.
- 24.17.6 `can_moderate` covers the map's settings: name, privacy (public or private), theme, and chat limits. It also covers moderating public-map comments (24.21).
- 24.17.7 `can_invite` covers invitations and approving access requests (24.21.6).

### 24.18 Map items, attribution, and deletion

- 24.18.1 Map items (pins, stops, notes, uploads, polls) carry no author reference. A member's items cannot be traced back to them.
- 24.18.2 Votes are keyed by user ID, never by display name. One vote per member per poll.
- 24.18.3 Polls, proposals (proposed and decided by), and other user-linked records keep their user reference until the user is anonymised.
- 24.18.4 Anonymising a user clears every user reference on the user's content: poll creator, proposer, decider, review author, chat sender, and public-map comment author. Access request deciders are cleared too. The audit log keeps a masked label instead (24.10.3).
- 24.18.5 Votes are keyed by user ID, and the vote record stays, so the tally holds. Anonymised votes show no name.
- 24.18.6 Account deletion has two choices only: keep name, or anonymise (default). Deleting content is a separate action that goes through trash.
- 24.18.7 Map items (pins, stops, notes, uploads) never carry a user reference, so they are unaffected.

### 24.19 Chat room

- 24.19.1 Each map has one chat room.
- 24.19.2 Any member who can view the map can read the chat. Viewers can read but cannot post, unless the role allows it.
- 24.19.3 A member can pin a message. Pinned messages never expire.
- 24.19.4 A map may set a sliding window in days (`chat_window_days`). Unpinned messages older than the window are deleted. The window is off by default.
- 24.19.5 A map may set a message count (`chat_message_count`). When unpinned messages exceed it, the oldest unpinned messages are deleted. The count is off by default.
- 24.19.6 Pinned messages count toward neither setting, and they never expire.
- 24.19.7 Chat messages count against the map quota (24.9).

### 24.20 Dashboard

- 24.20.1 An account holder sees two lists on their dashboard: all of their maps, and recently accessed maps.
- 24.20.2 Both lists come from `map_members`. A map's last access time is written at most every few minutes.
- 24.20.3 Trashed or deleted maps are excluded.
- 24.20.4 Guest memberships appear only after the guest converts to an account.

### 24.21 Public maps, comments, and access requests

- 24.21.1 A map is private by default. Its owner can make it public, which lists it on discovery.
- 24.21.2 Showcased maps are public maps that Wayfinder picks to feature. Owners cannot set this themselves.
- 24.21.3 Anyone can read a public map without joining it. Reading does not create a membership.
- 24.21.4 Account holders who can view a public map can comment on it. Guests and signed-out visitors cannot. Comments are a separate thread from the member chat (24.19).
- 24.21.5 Comments are moderated by members with `can_moderate`. A commenter can remove their own comment, and it goes to trash (24.7.1).
- 24.21.6 A viewer can request a higher role (for example, editor or voter) on a public map. The request names the role and waits for a member with `can_invite` to approve or decline it.
- 24.21.7 A viewer can have one pending request per map. The request expires after 7 days if no one decides.
- 24.21.8 An approved request creates or updates the membership at the requested role. It is the same as an invitation approval (24.5.2).
- 24.21.9 Comments and access requests count against the map quota (24.9).
- 24.21.10 Making a map private again hides its comments from non-members. The comments are kept, and they return if the map becomes public again.

### 24.22 Permissions by area and MVP scope (draft 6)

This section records the draft 6 decisions. Where it conflicts with 24.3.7, 24.4.1, 24.4.3 to 24.4.5, 24.4.7, or 24.6.1 to 24.6.2, it wins.

- 24.22.1 A role has twelve permission flags, and every flag is required on every role: canView, canPropose, canEditPlan, canEditStops, canEditRoutes, canEditMedia, canChat, canAcceptProposals, canModerate, canRemoveMembers, canInvite, and canViewAuditLog. canView covers reading the map and voting in polls (24.17.4). canEditPlan edits the shared plan. canEditStops covers stops and pins. canEditRoutes covers route options and the preferred flag. canEditMedia covers uploads. canChat covers posting, pinning, and unpinning chat messages.
- 24.22.2 canRemoveContent is removed. Each canEdit* flag also allows deleting items in its area. Deleted items go to trash (24.7.1) and are purged on the trash schedule. Removing another member's chat message needs canModerate (24.22.8). canRemoveMembers removes the member, not their content.
- 24.22.3 canPropose lets a member without the matching edit flag submit changes for review. Editors may also propose. A member without canEditPlan submits plan changes as proposals (24.22.6). canAcceptProposals decides proposals (24.4.2). Stop, route, and media changes have no proposal path in draft 6, so a member needs canEditStops, canEditRoutes, or canEditMedia to change those areas (see section 25).
- 24.22.4 Each new map gets four default roles. owner has all twelve flags. editor has canView, canPropose, canEditPlan, canEditStops, canEditRoutes, canEditMedia, canChat, canAcceptProposals, and canViewAuditLog. proposer has canView, canPropose, and canChat. viewer has canView only. Owners can change these roles and create custom ones (24.4.1). Co-owner is not a default role (see section 25).
- 24.22.5 A guest joins with the proposer role by default. An owner can grant a guest the editor role, and that guest then edits directly with the editor flags. Poll options still open or close to guests (24.4.7).
- 24.22.6 One Yjs document per map, named map:{mapId}, holds the plan text only. The collaboration connection is read-only unless the role has canEditPlan, and the collab token response says so in readOnly. Stops and pins are REST resources gated by canEditStops. Pins are not part of the Yjs document, so 24.6.1 and 24.6.2 do not apply. Text edits still merge without a counter (24.6.3).
- 24.22.7 Creating and updating route options needs canEditRoutes. Reading them needs canView. Modes stay walk, vehicle, bus, train, and plane. walk and vehicle return an estimate from the routing provider. bus, train, and plane return status no_estimate with null duration, distance, and geometry (7.6, 18.14.3).
- 24.22.8 canChat lets a member post, pin, and unpin chat messages, and delete their own. Deleting another member's message needs canModerate. Viewers cannot post in chat, which answers the question in 24.19.2. The moderation rule is an assumption (see section 25).
- 24.22.9 The guest cap in 24.3.7 counts only guests whose role has canPropose or any canEdit* flag. A map allows up to 5 such guests. Viewers are not capped (24.3.8).
- 24.22.10 Undo of one's own change (24.4.6) runs within the editing session through Yjs undo, because items carry no author (24.18.1). Withdrawing one's own proposal stays available (24.4.6).
- 24.22.11 Listing trash needs canView. Emptying trash and deleting one trash item need canModerate. This is an assumption (see section 25).
- 24.22.12 A non-member reading a public map (24.21.3) does not receive storageBytesUsed or storageQuotaBytes. Members with canView receive them.
- 24.22.13 GET /maps/{mapId}/requestable-roles lists the roles a signed-in non-member can request on a public map (24.21.6). A role is requestable when it grants a flag beyond canView and does not grant canInvite, canModerate, or canRemoveMembers. This rule is an assumption (see section 25). An access request must name a role from this list.
- 24.22.14 A guest whose join needs approval polls GET /invitations/{token}/guest-joins/{joinRequestId} for the outcome (24.5.2, 24.5.3). A guest converts to an account with POST /me/guest-conversions. The conversion adds email, password, and username to the same user ID (24.3.5, 24.16.7). The account password rule applies, not the guest password rule (24.3.2). Email verification is not defined yet (see section 25).
- 24.22.15 The first release (MVP) includes:
  - Accounts: sign-up with terms, sign-in, sign-out, profile, username, preferences, data export, and account deletion that keeps or anonymises content.
  - Dashboard and discover.
  - Maps: create, settings, visibility, and delete to trash.
  - Roles, members, and invitations.
  - Guest join and return, join requests, and access requests on public maps.
  - Collaborative plan with presence and offline edits, and proposals.
  - Stops with geocoding, and the map view.
  - Route options: walk and vehicle through OSRM. bus, train, and plane return no estimate.
  - Polls with role-restricted options and tiebreaks (18.13 is part of polls).
  - Chat with pins, public-map comments, and image uploads.
  - Trash, the audit log, and ownership offers.

  After the MVP: email, SMS, and push notifications, offline map packs (18.1), plan history UI (18.3), tier B and C features, reviews and ratings, AI agents, and privacy mode.

### 24.23 Subscriptions and billing

- 24.23.1 Accounts start on the free tier. An account holder can subscribe to the paid tier using Stripe Billing Checkout. The paid monthly price is configured on the backend; clients cannot choose or submit an arbitrary amount.
- 24.23.2 The backend changes a user's effective plan only after validating a Stripe webhook. A browser redirect or client request alone never grants paid access.
- 24.23.3 The backend stores only the Stripe customer ID, subscription ID, subscription status, and period/cancellation dates needed to manage access. Card details are collected and stored by Stripe.
- 24.23.4 A paid entitlement applies while the subscription is active or trialing. Past-due, unpaid, canceled, incomplete, or expired subscriptions use the free tier. Stripe webhook delivery is idempotent; duplicate and delayed events cannot restore stale access.
- 24.23.5 An account holder can open Stripe's hosted customer portal to manage the subscription and invoices. Wayfinder does not store card details or issue invoices itself.
- 24.23.6 Stripe Tax can calculate tax for subscription checkout only when the Stripe environment has an active registration for the applicable jurisdiction. The backend tax setting is disabled by default until registrations and tax behavior are configured.
- 24.23.7 Production and test/sandbox Stripe credentials, prices, webhook secrets, and customer data are separate. Test-mode credentials never grant production entitlements.

### 24.24 Database schema changes before the first production deploy (draft 10)

This section records the draft 10 decision. It supersedes the migration rule in 14.4 and in `AGENTS.md`, `.kiro/agents/database.md`, and the database skills, until the first production deploy.

- 24.24.1 Until the first production deploy there is no production database. The schema files may be edited in place and consolidated: `databases/postgres/migrations/*.sql` and `databases/sqlite/0001_initial.sql`.
- 24.24.2 A schema change before that deploy needs no new migration file and no rollback block. PostgreSQL and SQLite must still describe the same tables (14.1, 14.2).
- 24.24.3 The first production deploy on Neon starts the migration rule. From then, every PostgreSQL schema change is a new numbered file, `NNNN_short_description.sql`, and each file documents its rollback. Merged migration files are never edited.
- 24.24.4 Consolidating the existing files before the first deploy is a database agent task. This decision does not choose the consolidation.

### 24.25 Localization (draft 10)

This section records the draft 10 decision and resolves 16.4. The translation package is in `docs/localization/Wayfinder-i18n/`. Its README lists the rules for plural forms and interpolation.

- 24.25.1 The web client supports 13 locales: `en` (English, the default and fallback), `es`, `zh-CN`, `fr`, `pt-BR`, `de`, `ru`, `ar`, `hi`, `bn`, `ja`, `id`, and `tr`. Arabic (`ar`) is right-to-left.
- 24.25.2 The locale resolver maps a requested tag to a supported locale. `cn`, `zh`, and `zh-Hans` map to `zh-CN`. `pt` maps to `pt-BR`. A regional tag maps to its base language (for example `es-MX` to `es`). Traditional Chinese (`zh-Hant`, `zh-TW`, `zh-HK`, `zh-MO`) and any other unsupported tag map to `en`.
- 24.25.3 A message that is missing in the active locale shows its English text, key by key. A raw key is never shown. The package's `formatMessage` does not do this yet (see section 25).
- 24.25.4 Count messages choose a variant with `Intl.PluralRules` cardinal categories, not a `count === 1` check. The count messages are `error.RATE_LIMITED`, `poll.tallyLabel`, and `poll.votes`.
- 24.25.5 Numbers and numeric quantities are formatted with `Intl.NumberFormat` for the active locale. Explicit unit and 12-hour or 24-hour preferences still win over the locale default (styling 3.19 and 3.20).
- 24.25.6 The document root gets `lang` set to the active locale and `dir` set from the locale's direction. Arabic uses `dir="rtl"`. Layout uses CSS logical properties, so the interface mirrors in Arabic.
- 24.25.7 The English catalog and the resolver ship in the initial bundle. Each other locale's catalog loads once, when it is first selected, and the switch happens after it loads. This replaces the "every catalog ships" decision in `docs/002_TEST.md`.
- 24.25.8 The locale choice is `Preferences.locale`. A signed-out visitor keeps it in local storage under `wayfinder.preferences`. A signed-in user syncs it to the account. The first choice is the stored preference, then the browser language, then `en`. The contract keeps `locale` as a free string with no enum, so the backend accepts any string of up to 35 characters (see section 25).
- 24.25.9 Text for Chinese, Japanese, Arabic, Hindi, and Bengali uses a system font fallback, because the Fontsource families in `styling.md` do not cover those scripts.
- 24.25.10 The translations are machine drafts. A native speaker must review each locale before release, starting with privacy, billing (24.23), and account deletion copy.
- 24.25.11 These texts are not translated: user-generated content (plans, notes, chat, comments, and place names entered by users), external map labels, server-generated role names, brand names, and technical identifiers.

## 25. Open questions

All open questions from draft 2 to draft 4 are listed here. Items above that say "to be set" or "open question" refer to this list.

- 3.2: session length. Sessions expire after how long? 7 Days
- 4.6: how much a server copy must change before the member sees a merge view.
- 5.8: confirm that "plan and date" means a plan with dated stops.
- 6.5: the precision used for coordinates sent to the backend.
- 7.6: transit and plane provider coverage for target regions.
- 8.6: review process for promotions from user feeds.
- 12.8: data retention periods for each data type (see 24.14 for the proposed structure).
- 12.9: content ownership after a member deletes their account (see 24.12 for the proposed choice).
- 18.1.4: offline caching terms and pack size.
- 18.2.4: vote visibility and closing rules.
- 18.3.4: history visibility and retention.
- 18.4.5: how midpoint results are stored, and the privacy update 18.4 requires.
- 18.8.3: share link expiry and member name visibility.
- 19.3: in-app ratings and any paid review API.
- 20.4: agent platforms, edit rights, and routing.
- 21.10: SMTP provider, unsubscribe rules, and SMS provider.
- 21.11: push notification visibility on the lock screen.
- 24.10.4: how old must audit entries be before a user can summarise them? Compression is manual only, so is a minimum age needed?
- 24.10.4: should byte-level compression (gzip) be used at all, or only summaries?
- 24.10.6: what are the default revision limits per plan tier? The default is unlimited.
- 24.13.1: is 7 days the right queue length for ownership transfer?
- 24.13.5 to 24.13.7: is the 7-day inbox window the same as the ownership queue, and can a recipient reopen an offer after it passes on?
- 24.14.9: what is the buffer capacity for the email queue, and should the oldest or newest unsent email be dropped first?
- 24.14.9: what happens to a dropped email, and should the user be told?
- 24.15: what does privacy mode change now that reviews are kept for all users? Does it hide reviews from other members, or only stop the reviews from appearing in public?
- 24.3.7: the guest cap of 5, which may change with storage cost estimates.
- 24.9.1: the default quota size, which may change with the plan tier.
- 24.7.2: the premium tier names and prices, and the purge periods for other tiers.
- Can a user restore an item from trash before its purge date? (Currently only manual permanent deletion is decided.)
- Does trash from a Delete choice (24.12) need a shorter period by default?
- Do images uploaded by guests count against the quota in the same way?
- How many map access tokens can one guest membership hold at once? (Replaces the session question, see 24.16.6.)
- 24.18: do votes end when a poll closes, or are they kept?
- 24.19: should chat have a per-day message limit?
- 24.19.2: can viewers post in chat, or is it read only?
- 24.20: how many recent maps does the dashboard show?
- 24.16.8 and 24.17.4: can viewers vote? 24.17.4 gives every member a vote, but 24.16.8 limits a viewer to open polls. Confirm one rule.
- 24.21.3: can signed-out visitors read public maps, or must they sign in first?
- 24.21.6: can a non-member request access to a public map, or only a viewer?
- 24.21.7: is 7 days the right expiry for an access request?
- 24.21.4: is there a comment rate limit per account and per map?
- 24.21.2: who chooses showcased maps, and on what criteria?
- 24.4.1 and 24.22.4: is a co-owner default role wanted, or only custom roles?
- 24.22.3: how does a proposer submit stop, route, and media changes? No proposal path exists in draft 6.
- 24.22.8: should only canModerate members delete other members' chat messages?
- 24.22.11: are the trash list (canView) and the empty and delete actions (canModerate) the right permissions?
- 24.22.13: is the requestable-roles rule right? It excludes roles with canInvite, canModerate, or canRemoveMembers.
- 24.22.14: how is email verified for a guest conversion, and is an unverified email stored?
- 18.13.5: which role may run a tiebreak? The contract assumes canModerate.
- 24.24: should `databases/sqlite/` follow the append-only rule after the first production deploy, or stay a development-only file?
- 24.25.8: should the backend or the contract reject a locale outside the 13 tags, or keep `locale` a free string?
- 24.25.3: the package's `formatMessage` throws on a missing key rather than falling back to English. Is the per-key fallback required before the catalogs drift apart?
- 24.25.10: is native review a release gate for each locale, and who reviews it?
- 24.25: do the terms of service and privacy pages need translated legal text, or is the single-language copy with a version number acceptable in every locale?

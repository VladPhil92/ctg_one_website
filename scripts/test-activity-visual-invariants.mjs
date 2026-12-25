import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [activityPage, notificationsPage, timeline, inbox, css] = await Promise.all([
  read('src/app/dashboard/actividad/page.tsx'), read('src/app/dashboard/notificaciones/page.tsx'),
  read('src/components/dashboard/ActivityTimeline.tsx'), read('src/components/dashboard/DashboardNotificationInbox.tsx'),
  read('src/components/dashboard/NotificationVisual.module.css'),
]);

// Both pages keep their auth gates and only gain the area shell.
for (const [name, source, next] of [['actividad', activityPage, '/dashboard/actividad'], ['notificaciones', notificationsPage, '/dashboard/notificaciones']]) {
  assert.match(source, /data-area="invest" className=\{`\$\{styles\.page\}/, `${name}: area shell`);
  assert.match(source, /redirect\(/, `${name}: still redirects anonymous users`);
  assert.ok(source.includes(next), `${name}: still points to its own login return path`);
  assert.match(source, /auth\.getUser\(\)/, `${name}: still validates the user on the server`);
}
assert.match(notificationsPage, /email_confirmed_at/, 'notifications still require a confirmed email');
assert.match(activityPage, /key=\{user\.id\}/, 'activity feed stays keyed by user');

// Existing copy survives: illustration is additive, and only on the full pages (the home preview and the bell panel keep their one line).
assert.match(timeline, /Aún no hay movimientos para mostrar\./);
assert.match(timeline, /Cuando deposites, invistas o avances en una solicitud, lo verás aquí\./);
assert.match(timeline, /filterable\s*\?\s*<div role="status"><EmptyState kind="activity"/);
assert.match(inbox, /No hay notificaciones que coincidan con los filtros\./);
assert.match(inbox, /Aún no tienes notificaciones disponibles\./);
assert.match(inbox, /expanded \? <div data-no-translate><EmptyState/);

// Unread is still stated in text, not only by the colored bar.
assert.match(inbox, /item\.readAt \? 'Leída' : 'Sin leer'/);
assert.match(inbox, /data-unread=\{!item\.readAt\}/);
// The inbox's actions and endpoint are untouched.
for (const fragment of ["'/api/dashboard/notifications'", "method: 'PATCH'", 'Marcar leída', 'Ver historial']) assert.ok(inbox.includes(fragment), `inbox lost: ${fragment}`);
// Presentation layer has no data access, honors reduced motion and forced colors.
assert.doesNotMatch(css, /url\(|@import/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /forced-colors: active/);
console.log('activity and notifications visual invariants passed');
